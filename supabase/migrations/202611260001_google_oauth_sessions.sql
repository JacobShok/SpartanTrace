-- Upgrade v2 deployments to support Google OAuth / SJSU Okta sessions directly.
BEGIN;

CREATE OR REPLACE FUNCTION private.sync_auth_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.email IS NULL OR NEW.email !~* '^[^[:space:]@]+@sjsu[.]edu$' THEN
   RAISE EXCEPTION 'A valid @sjsu.edu email is required';
 END IF;
 IF NEW.email_confirmed_at IS NOT NULL THEN
   INSERT INTO public.profiles(id,email,name)
   VALUES (NEW.id::text,lower(NEW.email),coalesce(nullif(btrim(NEW.raw_user_meta_data->>'full_name'),''),nullif(btrim(NEW.raw_user_meta_data->>'name'),''),split_part(NEW.email,'@',1)))
   ON CONFLICT (id) DO UPDATE SET email=excluded.email;
 END IF;
 RETURN NEW;
END $$;

DROP FUNCTION IF EXISTS public.login_begin(text),public.login_finish(text,text,boolean,text),public.login_cancel(text,text);

CREATE OR REPLACE FUNCTION public.app_action(action text, payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 me public.profiles; l public.listings; c public.claims; v public.conversations; m public.messages;
 a public.lost_item_alerts; r public.reports; target_user public.profiles; n public.notifications;
 target text:=payload->>'id'; result jsonb; v_reason text:=btrim(payload->>'reason'); stamp timestamptz:=clock_timestamp();
 new_status text:=payload->>'status'; new_id text:=gen_random_uuid()::text; content_type text:=payload->>'contentType';
 owner_id text; owner_name text; snippet text; related text;
BEGIN
 -- A signed-in identity may revoke its own app grant even after expiry or suspension.
 IF action='logout' THEN
  IF auth.uid() IS NOT NULL AND nullif(auth.jwt()->>'session_id','') IS NOT NULL THEN
   INSERT INTO private.app_sessions(session_id,user_id,last_activity)
   VALUES(auth.jwt()->>'session_id',auth.uid()::text,'epoch')
   ON CONFLICT(session_id) DO UPDATE SET last_activity='epoch';
  END IF;
  RETURN '{}'::jsonb;
 END IF;
 -- Verified @sjsu.edu OAuth sessions initialize their inactivity grant on first session sync.
 IF action='session' THEN
  SELECT * INTO me FROM public.profiles WHERE id=auth.uid()::text;
  IF me.id IS NULL OR me.is_suspended OR NOT EXISTS(
   SELECT 1 FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
   WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL
   AND u.email ~* '^[^[:space:]@]+@sjsu[.]edu$'
   AND s.id::text=auth.jwt()->>'session_id'
   AND (
    EXISTS(SELECT 1 FROM private.app_sessions sess WHERE sess.session_id=s.id::text AND sess.user_id=me.id AND sess.last_activity>now()-interval '30 minutes')
    OR (NOT EXISTS(SELECT 1 FROM private.app_sessions sess WHERE sess.session_id=s.id::text) AND s.created_at>now()-interval '30 minutes')
   )
  ) THEN
   RAISE EXCEPTION 'Sign in with an active, verified SJSU account. Your session may have expired.' USING ERRCODE='42501';
  END IF;
  INSERT INTO private.app_sessions(session_id,user_id,last_activity) VALUES(auth.jwt()->>'session_id',me.id,stamp)
  ON CONFLICT(session_id) DO UPDATE SET last_activity=excluded.last_activity;
  RETURN to_jsonb(me);
 END IF;
 IF NOT private.active_user() THEN RAISE EXCEPTION 'Sign in with an active, verified SJSU account. Your session may have expired.' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT me FROM public.profiles WHERE id=auth.uid()::text;
 IF action IN ('resolve_report','remove_listing','remove_message','suspend_user','report_context') AND NOT me.is_admin THEN
  RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501';
 END IF;
 IF action IN ('create_listing','update_listing') THEN
  IF length(btrim(payload->>'title'))<4 OR length(btrim(payload->>'description'))<10
  OR coalesce(btrim(payload->>'title'),'')='' OR coalesce(btrim(payload->>'description'),'')=''
  OR coalesce(btrim(payload->>'photoUrl'),'')='' OR coalesce(btrim(payload->>'locationFound'),'')=''
  OR coalesce(payload->>'category','') NOT IN ('Electronics','Keys','IDs & Cards','Clothing & Apparel','Accessories','Books & Supplies','Bags & Backpacks','Other')
  OR coalesce(payload->>'dateFound','') !~ '^\d{4}-\d{2}-\d{2}$' THEN
   RAISE EXCEPTION 'Provide a title (4+ characters), description (10+), photo, category, location, and valid date';
  END IF;
  IF (payload->>'dateFound')::date > (now() AT TIME ZONE 'America/Los_Angeles')::date THEN RAISE EXCEPTION 'Date found cannot be in the future'; END IF;
  IF (payload->>'photoUrl') !~ '^(https?://|data:image/(png|jpeg|webp|gif);base64,)' THEN RAISE EXCEPTION 'Use an image URL or upload a PNG, JPEG, WebP, or GIF'; END IF;
  IF length(payload->>'photoUrl')>7000000 THEN RAISE EXCEPTION 'Photo must be smaller than 5 MB'; END IF;
  IF action='create_listing' THEN
   INSERT INTO public.listings(id,finder_id,finder_name,finder_email,title,description,photo_url,category,location_found,date_found)
   VALUES(new_id,me.id,me.name,me.email,btrim(payload->>'title'),btrim(payload->>'description'),payload->>'photoUrl',payload->>'category',btrim(payload->>'locationFound'),(payload->>'dateFound')::date) RETURNING * INTO l;
  ELSE
   SELECT * INTO l FROM public.listings WHERE id=target FOR UPDATE;
   IF l.id IS NULL OR l.finder_id<>me.id OR l.is_removed OR l.status='Returned' THEN RAISE EXCEPTION 'Only the Finder can edit an active listing'; END IF;
   UPDATE public.listings SET title=btrim(payload->>'title'),description=btrim(payload->>'description'),photo_url=payload->>'photoUrl',category=payload->>'category',location_found=btrim(payload->>'locationFound'),date_found=(payload->>'dateFound')::date,updated_at=stamp WHERE id=target RETURNING * INTO l;
  END IF;
  RETURN to_jsonb(l);
 ELSIF action='listing_status' THEN
  SELECT * INTO l FROM public.listings WHERE id=target FOR UPDATE;
  IF l.id IS NULL OR l.finder_id<>me.id OR l.is_removed THEN RAISE EXCEPTION 'Only the Finder can change this listing'; END IF;
  IF NOT ((l.status='Available' AND new_status='Pending' AND EXISTS(SELECT 1 FROM public.claims WHERE listing_id=l.id AND status='Pending'))
   OR (l.status='Pending' AND new_status='Available' AND NOT EXISTS(SELECT 1 FROM public.claims WHERE listing_id=l.id AND status='Accepted'))
   OR (l.status='Claimed' AND new_status='Returned' AND coalesce((payload->>'confirmed')::boolean,false))) THEN
   RAISE EXCEPTION 'Review claims before accepting; only a Claimed item can be confirmed Returned';
  END IF;
  UPDATE public.listings SET status=new_status,return_date=CASE WHEN new_status='Returned' THEN stamp ELSE return_date END,updated_at=stamp WHERE id=target RETURNING * INTO l;
  IF new_status='Returned' THEN
   FOR c IN SELECT * FROM public.claims WHERE listing_id=target AND status='Accepted' LOOP
    PERFORM private.notify(c.claimant_id,'item_returned','Item return completed',l.title,'listing',l.id);
   END LOOP;
  END IF;
  RETURN to_jsonb(l);
 ELSIF action='delete_listing' THEN
  SELECT * INTO l FROM public.listings WHERE id=target FOR UPDATE;
  IF l.id IS NULL OR l.finder_id<>me.id OR l.is_removed THEN RAISE EXCEPTION 'Only the Finder can delete this listing'; END IF;
  DELETE FROM public.notifications
  WHERE (link_type='listing' AND link_id=l.id)
     OR (link_type='conversation' AND link_id IN (SELECT id FROM public.conversations WHERE listing_id=l.id));
  DELETE FROM public.listings WHERE id=l.id;
 ELSIF action='create_claim' THEN
  SELECT * INTO l FROM public.listings WHERE id=payload->>'listingId' FOR UPDATE;
  IF l.id IS NULL OR l.is_removed OR l.status<>'Available' OR l.finder_id=me.id THEN RAISE EXCEPTION 'You can claim only another Finder''s Available item'; END IF;
  IF length(btrim(coalesce(payload->>'proofDescription','')))<10 THEN RAISE EXCEPTION 'Provide at least 10 characters of ownership evidence'; END IF;
  IF EXISTS(SELECT 1 FROM public.claims WHERE listing_id=l.id AND claimant_id=me.id AND status<>'Rejected') THEN RAISE EXCEPTION 'You already have an active claim for this item'; END IF;
  INSERT INTO public.claims(id,listing_id,claimant_id,claimant_name,claimant_email,proof_description) VALUES(new_id,l.id,me.id,me.name,me.email,btrim(payload->>'proofDescription')) RETURNING * INTO c;
  INSERT INTO public.conversations(id,claim_id,listing_id,finder_id,claimant_id) VALUES(gen_random_uuid()::text,c.id,l.id,l.finder_id,me.id) RETURNING * INTO v;
  INSERT INTO public.messages(id,conversation_id,sender_id,sender_name,content) VALUES(gen_random_uuid()::text,v.id,me.id,me.name,'Ownership evidence: ' || c.proof_description);
  PERFORM private.notify(l.finder_id,'claim_received','New ownership claim',me.name || ' submitted a claim for ' || l.title,'conversation',v.id);
  RETURN jsonb_build_object('claim',to_jsonb(c),'conversation',to_jsonb(v));
 ELSIF action='claim_status' THEN
  SELECT * INTO l FROM public.listings WHERE id=(SELECT listing_id FROM public.claims WHERE id=target) FOR UPDATE;
  SELECT * INTO c FROM public.claims WHERE id=target FOR UPDATE;
  IF c.id IS NULL OR l.finder_id<>me.id OR l.is_removed OR l.status NOT IN ('Available','Pending') OR c.status<>'Pending' OR new_status NOT IN ('Accepted','Rejected') THEN RAISE EXCEPTION 'This claim cannot be changed'; END IF;
  UPDATE public.claims SET status=new_status,updated_at=stamp WHERE id=target RETURNING * INTO c;
  SELECT * INTO v FROM public.conversations WHERE claim_id=c.id;
  PERFORM private.notify(c.claimant_id,CASE WHEN new_status='Accepted' THEN 'claim_accepted' ELSE 'claim_rejected' END,'Claim ' || lower(new_status),l.title,'conversation',v.id);
  IF new_status='Accepted' THEN
   FOR target_user IN SELECT p.* FROM public.profiles p JOIN public.claims other ON other.claimant_id=p.id WHERE other.listing_id=l.id AND other.status='Pending' LOOP
    PERFORM private.notify(target_user.id,'claim_rejected','Another claimant was accepted',l.title,'listing',l.id);
   END LOOP;
   UPDATE public.claims SET status='Rejected',updated_at=stamp WHERE listing_id=l.id AND id<>c.id AND status='Pending';
   UPDATE public.listings SET status='Claimed',updated_at=stamp WHERE id=l.id;
  END IF;
  RETURN to_jsonb(c);
 ELSIF action='conversations' THEN
  SELECT coalesce(jsonb_agg(row_to_json(q) ORDER BY q.updated_at DESC),'[]') INTO result FROM
  (SELECT qconv.*,CASE WHEN qlisting.is_removed AND NOT me.is_admin THEN 'Listing removed' ELSE qlisting.title END AS listing_title,
   CASE WHEN qlisting.is_removed AND NOT me.is_admin THEN NULL ELSE qlisting.photo_url END AS listing_photo,qlisting.finder_name,qclaim.claimant_name,
   (qlisting.is_removed OR qlisting.status='Returned' OR me.id NOT IN (qconv.finder_id,qconv.claimant_id)) AS is_read_only,
   (SELECT content FROM public.messages qmsg WHERE qmsg.conversation_id=qconv.id AND NOT qmsg.is_removed ORDER BY created_at DESC LIMIT 1) AS last_message
   FROM public.conversations qconv JOIN public.listings qlisting ON qlisting.id=qconv.listing_id JOIN public.claims qclaim ON qclaim.id=qconv.claim_id
   WHERE qconv.finder_id=me.id OR qconv.claimant_id=me.id OR me.is_admin) q;
  RETURN result;
 ELSIF action='send_message' THEN
  SELECT * INTO v FROM public.conversations WHERE id=target;
  IF v.id IS NULL OR me.id NOT IN (v.finder_id,v.claimant_id) THEN RAISE EXCEPTION 'Only conversation participants can send messages'; END IF;
  SELECT * INTO l FROM public.listings WHERE id=v.listing_id FOR UPDATE;
  IF l.is_removed OR l.status='Returned' THEN RAISE EXCEPTION 'This conversation is read-only'; END IF;
  IF length(btrim(coalesce(payload->>'content','')))=0 OR length(payload->>'content')>5000 THEN RAISE EXCEPTION 'Messages must contain 1–5000 characters'; END IF;
  INSERT INTO public.messages(id,conversation_id,sender_id,sender_name,content) VALUES(new_id,v.id,me.id,me.name,btrim(payload->>'content')) RETURNING * INTO m;
  UPDATE public.conversations SET updated_at=stamp WHERE id=v.id;
  PERFORM private.notify(CASE WHEN me.id=v.finder_id THEN v.claimant_id ELSE v.finder_id END,'new_message','New message from ' || me.name,left(m.content,160),'conversation',v.id);
  RETURN to_jsonb(m);
 ELSIF action='create_alert' THEN
  IF coalesce(btrim(payload->>'keywords'),'')='' AND coalesce(btrim(payload->>'category'),'')='' AND coalesce(btrim(payload->>'location'),'')='' THEN RAISE EXCEPTION 'At least one alert criterion is required'; END IF;
  IF nullif(payload->>'dateLost','')::date > (now() AT TIME ZONE 'America/Los_Angeles')::date THEN RAISE EXCEPTION 'Date lost cannot be in the future'; END IF;
  INSERT INTO public.lost_item_alerts(id,user_id,keywords,category,location,date_lost) VALUES(new_id,me.id,btrim(coalesce(payload->>'keywords','')),nullif(btrim(payload->>'category'),''),nullif(btrim(payload->>'location'),''),nullif(payload->>'dateLost','')::date) RETURNING * INTO a;
  PERFORM private.match_alerts(NULL,a.id);
  RETURN to_jsonb(a);
 ELSIF action='delete_alert' THEN
  DELETE FROM public.lost_item_alerts WHERE id=target AND user_id=me.id RETURNING * INTO a;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Alert not found'; END IF;
 ELSIF action='read_notification' THEN
  UPDATE public.notifications SET is_read=true WHERE id=target AND user_id=me.id RETURNING * INTO n;
  IF n.id IS NULL THEN RAISE EXCEPTION 'Notification not found'; END IF;
 ELSIF action='read_all_notifications' THEN
  UPDATE public.notifications SET is_read=true WHERE user_id=me.id;
 ELSIF action='create_report' THEN
  IF coalesce(v_reason,'')='' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  target:=payload->>'contentId';
  IF content_type='listing' THEN
   SELECT * INTO l FROM public.listings WHERE id=target AND NOT is_removed;
   IF l.id IS NULL OR NOT private.can_read_listing(l.id) THEN RAISE EXCEPTION 'Listing unavailable'; END IF;
   owner_id:=l.finder_id; owner_name:=l.finder_name; snippet:=l.title || E'\n' || l.description;
  ELSIF content_type='message' THEN
   SELECT * INTO m FROM public.messages WHERE id=target AND NOT is_removed;
   IF m.id IS NULL OR NOT private.can_read_conversation(m.conversation_id) THEN RAISE EXCEPTION 'Message unavailable'; END IF;
   owner_id:=m.sender_id; owner_name:=m.sender_name; snippet:=m.content;
  ELSIF content_type='user' THEN
   SELECT * INTO target_user FROM public.profiles WHERE id=target;
   IF target_user.id IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
   owner_id:=target_user.id; owner_name:=target_user.name; snippet:=target_user.name;
  ELSE RAISE EXCEPTION 'Invalid report type'; END IF;
  INSERT INTO public.reports(id,reporter_id,reporter_name,content_type,content_id,owner_id,owner_name,reason,content_snippet)
  VALUES(new_id,me.id,me.name,content_type,target,owner_id,owner_name,v_reason,snippet) RETURNING * INTO r;
  RETURN to_jsonb(r);
 ELSIF action='report_context' THEN
  SELECT * INTO r FROM public.reports WHERE id=target;
  IF r.content_type='message' THEN
   SELECT to_jsonb(qmsg) || jsonb_build_object('conversation',to_jsonb(qconv),'listing',to_jsonb(qlisting)) INTO result
   FROM public.messages qmsg JOIN public.conversations qconv ON qconv.id=qmsg.conversation_id JOIN public.listings qlisting ON qlisting.id=qconv.listing_id WHERE qmsg.id=r.content_id;
  ELSIF r.content_type='listing' THEN SELECT to_jsonb(qlisting) INTO result FROM public.listings qlisting WHERE id=r.content_id;
  ELSE SELECT to_jsonb(p) INTO result FROM public.profiles p WHERE id=r.content_id; END IF;
  RETURN coalesce(result,'{}');
 ELSIF action='resolve_report' THEN
  IF coalesce(v_reason,'')='' OR new_status NOT IN ('Dismissed','Confirmed') THEN RAISE EXCEPTION 'Resolution and administrative reason are required'; END IF;
  UPDATE public.reports SET status=new_status,resolved_by=me.id,resolved_at=stamp,admin_notes=v_reason WHERE id=target AND status='Pending' RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Pending report not found'; END IF;
  INSERT INTO public.admin_audit_logs(id,admin_id,admin_name,action,target_id,target_type,reason)
  VALUES(new_id,me.id,me.name,'RESOLVE_REPORT',target,'report',new_status || ': ' || v_reason);
  RETURN to_jsonb(r);
 ELSIF action IN ('remove_listing','remove_message') THEN
  IF coalesce(v_reason,'')='' THEN RAISE EXCEPTION 'Administrative reason is required'; END IF;
  IF action='remove_listing' THEN
   UPDATE public.listings SET is_removed=true,moderation_reason=v_reason,updated_at=stamp WHERE id=target AND NOT is_removed RETURNING * INTO l;
   IF l.id IS NULL THEN RAISE EXCEPTION 'Active listing not found'; END IF;
   UPDATE public.notifications SET message='This listing was removed.' WHERE link_type='listing' AND link_id=l.id;
   owner_id:=l.finder_id; related:=l.id; content_type:='listing';
  ELSE
   UPDATE public.messages SET is_removed=true WHERE id=target AND NOT is_removed RETURNING * INTO m;
   IF m.id IS NULL THEN RAISE EXCEPTION 'Active message not found'; END IF;
   UPDATE public.notifications SET message='A message in this conversation was removed.' WHERE type='new_message' AND link_id=m.conversation_id AND message=left(m.content,160);
   owner_id:=m.sender_id; related:=m.conversation_id; content_type:='message';
  END IF;
  PERFORM private.notify(owner_id,'content_removed',initcap(content_type) || ' removed','Reason: ' || v_reason,CASE WHEN content_type='listing' THEN 'listing' ELSE 'conversation' END,related);
  INSERT INTO public.admin_audit_logs(id,admin_id,admin_name,action,target_id,target_type,reason)
  VALUES(new_id,me.id,me.name,upper(action),target,content_type,v_reason);
 ELSIF action='suspend_user' THEN
  IF target=me.id OR coalesce(v_reason,'')='' THEN RAISE EXCEPTION 'Provide a reason and select another account'; END IF;
  UPDATE public.profiles SET is_suspended=(payload->>'isSuspended')::boolean WHERE id=target RETURNING * INTO target_user;
  IF target_user.id IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
  IF target_user.is_suspended THEN
   INSERT INTO private.app_sessions(session_id,user_id,last_activity)
   SELECT id::text,user_id::text,'epoch'::timestamptz FROM auth.sessions WHERE user_id::text=target
   ON CONFLICT(session_id) DO UPDATE SET last_activity='epoch';
  END IF;
  INSERT INTO public.admin_audit_logs(id,admin_id,admin_name,action,target_id,target_type,reason)
  VALUES(new_id,me.id,me.name,CASE WHEN target_user.is_suspended THEN 'SUSPEND_USER' ELSE 'RESTORE_USER' END,target,'user',v_reason);
  RETURN to_jsonb(target_user);
 ELSE RAISE EXCEPTION 'Unknown action'; END IF;
 RETURN '{}'::jsonb;
END $$;

CREATE OR REPLACE FUNCTION public.app_version() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT 4 $$;
REVOKE ALL ON FUNCTION public.app_version() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_version() TO anon,authenticated;

COMMIT;
