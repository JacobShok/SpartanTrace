import { test, expect, type Page } from '@playwright/test';
import { backend } from './backend';
async function signIn(page:Page, api:Awaited<ReturnType<typeof backend>>, name:string) {
 api.setOAuthEmail(`${name}@sjsu.edu`);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
 await expect(page.getByRole('button',{name:'Account menu'})).toBeVisible();
}
async function signOut(page:Page) {
 await page.getByRole('button',{name:'Account menu'}).click();
 await page.getByRole('button',{name:'Sign out'}).click();
 await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
}

test('setup and sign-in never invent an authenticated session',async ({page})=>{
 await page.goto('/');
 await expect(page.getByRole('alert')).toContainText('Connect Supabase');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('Connect Supabase');
 await expect(page.getByRole('button',{name:'Account menu'})).toHaveCount(0);
});

test('Finder and Looker complete posting, alert matching, claim, chat, approval and return through the UI',async ({browser})=>{
 const api=await backend();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',dialog=>dialog.accept());
 try {
 await page.goto('/');await signIn(page,api,'looker');
 await page.getByRole('button',{name:'Set match alert',exact:true}).click();
 await page.getByPlaceholder('Keywords (e.g. AirPods, Hydro Flask, keys)...').fill('blue bag');
 await page.getByRole('button',{name:'Add Alert'}).click();
 await expect(page.getByText('blue bag',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close dialog'}).click(); await signOut(page);
 await signIn(page,api,'finder');await page.getByRole('button',{name:'Report Item',exact:true}).click();
 await page.getByLabel('Item title').fill('Blue campus backpack');
 await page.getByLabel('Category',{exact:true}).selectOption('Bags & Backpacks');
 await page.getByLabel('Location found').selectOption('Diaz Compean Student Union');
 await page.getByLabel('Description',{exact:true}).fill('A blue bag with black straps and books inside.');
 await page.getByRole('button',{name:'Review listing',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Upload a photo');
 await page.getByPlaceholder('Or paste direct image URL...').fill('https://example.com/bag.jpg');
 await page.getByRole('button',{name:'Review listing',exact:true}).click();
 await expect(page.getByRole('region',{name:'Review listing'})).toContainText('Blue campus backpack');
 await expect(page.getByRole('heading',{name:'Blue campus backpack',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Edit details',exact:true}).click();
 await expect(page.getByLabel('Item title')).toHaveValue('Blue campus backpack');
 await page.getByRole('button',{name:'Review listing',exact:true}).click();
 await page.getByRole('button',{name:'Publish to Registry'}).click();
 await expect(page.getByRole('status')).toContainText('published successfully');
 await page.getByRole('button',{name:'View published listing',exact:true}).click();
 await expect(page.getByRole('button',{name:'Edit Listing'})).toBeVisible();
 await page.getByRole('button',{name:'Close dialog'}).click();
 await expect(page.getByRole('heading',{name:'Blue campus backpack'})).toBeVisible();
 await page.getByRole('heading',{name:'Blue campus backpack'}).click();
 await page.getByRole('button',{name:'Edit Listing'}).click();
 await page.getByLabel('Item title').fill('Blue campus backpack updated');
 await page.getByLabel('Photo URL',{exact:true}).fill('https://example.com/updated-bag.jpg');
 await page.getByLabel('Description',{exact:true}).fill('A blue bag with black straps and a red notebook inside.');
 await page.getByRole('button',{name:'Save Edits'}).click();
 await expect(page.getByRole('heading',{name:'Blue campus backpack updated'}).last()).toBeVisible();
 await expect(page.getByRole('img',{name:'Blue campus backpack updated',exact:true}).last()).toHaveAttribute('src','https://example.com/updated-bag.jpg');
 await page.getByRole('button',{name:'Close dialog'}).click();
 await signOut(page);await signIn(page,api,'looker');
 await page.getByRole('button',{name:'Notifications',exact:true}).click();
 await expect(page.getByText('Possible item match')).toBeVisible();
 await page.getByText('Possible item match').click();
 await page.getByRole('button',{name:'Submit Ownership Claim'}).click();
 await page.getByLabel('Proof of ownership').fill('There is a red notebook and a yellow keyring inside.');
 await page.getByRole('button',{name:'Submit Claim & Open Chat'}).click();
 await expect(page.getByText('Ownership evidence:',{exact:false})).toBeVisible();
 await page.getByPlaceholder('Message finder...').fill('Can we meet at the library?');
 await page.locator('form').last().getByRole('button').click();
 await expect(page.getByText('Can we meet at the library?',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close chat'}).click();
 // The listing detail is still open beneath the chat and now offers Open Chat.
 await expect(page.getByRole('button',{name:'Submit Ownership Claim'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Open Chat'})).toBeVisible();
 await page.getByRole('button',{name:'Close dialog'}).click();
 await page.getByRole('heading',{name:'Blue campus backpack updated'}).click();
 await expect(page.getByRole('button',{name:'Open Chat'})).toBeVisible();
 await page.getByRole('button',{name:'Open Chat'}).click();
 await expect(page.getByText('Can we meet at the library?',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close chat'}).click();
 await signOut(page);await signIn(page,api,'finder');
 await page.getByRole('heading',{name:'Blue campus backpack updated'}).click();
 await expect(page.getByText('Claims Received (1)')).toBeVisible();
 await expect(page.getByRole('button',{name:'Accept Claim'})).toBeEnabled();
 await page.getByRole('button',{name:'Accept Claim'}).click();
 await page.getByRole('button',{name:'Confirm item returned'}).click();
 await expect(page.getByText('This record is read-only.',{exact:false})).toBeVisible();
 await expect(page.getByRole('button',{name:'Edit Listing'})).toBeDisabled();
 await page.getByRole('button',{name:'Close dialog'}).click();
 await expect(page.getByRole('heading',{name:'Blue campus backpack updated'})).toHaveCount(0);
 await page.getByRole('button',{name:'My listings',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Blue campus backpack updated'}).last()).toBeVisible();
 await signOut(page);await signIn(page,api,'looker');
 await page.getByRole('button',{name:'My claims',exact:true}).click();
 await page.getByRole('heading',{name:'Blue campus backpack updated'}).click();
 await expect(page.getByRole('heading',{name:'Your claims'})).toBeVisible();
 await expect(page.getByText('Accepted ·',{exact:false})).toBeVisible();
 expect(errors).toEqual([]);
 } finally {await context.close();await api.close();}
});

test('sign-in modal has a single Continue with Google button and redirects to Google OAuth',async ({browser})=>{
 const api=await backend();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 try {
 await page.goto('/');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByRole('textbox')).toHaveCount(0);
 await expect(dialog.getByLabel('Password')).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:/create/i})).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'Continue with Google',exact:true})).toHaveCount(1);
 api.setOAuthEmail('new.spartan@sjsu.edu');
 await dialog.getByRole('button',{name:'Continue with Google',exact:true}).click();
 await expect(page.getByRole('button',{name:'Account menu'})).toBeVisible();
 expect(api.oauthRequests).toEqual([
  {provider:'google',hd:'sjsu.edu',prompt:'select_account',redirectTo:'http://127.0.0.1:5173'},
 ]);
 } finally {await context.close();await api.close();}
});

test('reports, message/listing removal, account suspension/restoration and audit log work in the Admin UI',async ({browser})=>{
 const api=await backend();await api.seed();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'Reviewed misuse and supporting evidence':undefined));
 try {
 await page.goto('/');await signIn(page,api,'looker');
 await page.getByRole('heading',{name:'Silver laptop'}).click();
 await page.getByRole('button',{name:'Report violation or inaccurate listing'}).click();
 await page.getByRole('button',{name:'Submit Report'}).click();
 await expect(page.getByText('A reason is required before submitting a report.')).toBeVisible();
 await page.getByLabel('Reason',{exact:true}).fill('Misleading item description');await page.getByRole('button',{name:'Submit Report'}).click();
 await page.getByRole('button',{name:'Claims & Messages'}).click();
 await expect(page.getByText('This message should be reviewed by an administrator',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Report message'}).click({force:true});
 await page.getByLabel('Reason',{exact:true}).fill('Inappropriate message');await page.getByRole('button',{name:'Submit Report'}).click();
 await page.getByRole('button',{name:'Close chat'}).click();await signOut(page);await signIn(page,api,'admin');
 await page.getByRole('button',{name:'Account menu'}).click();await page.getByRole('button',{name:'Admin Panel'}).click();
 await expect(page.getByRole('button',{name:'Reports (2)'})).toBeVisible();
 await page.getByText('By looker • Inappropriate message',{exact:true}).click();
 await expect(page.getByText('Content owner: finder',{exact:true})).toBeVisible();
 await expect(page.getByText('Related listing: Silver laptop · Available')).toBeVisible();
 await page.getByRole('button',{name:'Confirm Violation'}).click();
 await expect(page.getByRole('alert')).toContainText('administrative reason');
 await page.getByPlaceholder('Administrative reason (required)...').fill('Message violates community rules');
 await page.getByRole('button',{name:'Confirm Violation'}).click();
 await expect(page.getByRole('button',{name:'Reports (1)'})).toBeVisible();
 await page.getByText('By looker • Inappropriate message',{exact:true}).click();
 await expect(page.getByRole('button',{name:'Content removed',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Listings',exact:true}).click();
 await page.getByRole('button',{name:'Remove',exact:true}).click();
 await expect(page.getByText('Silver laptop',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Accounts',exact:true}).click();
 const row=page.getByText('looker@sjsu.edu',{exact:true}).locator('../..');
 await row.getByRole('button',{name:'Suspend',exact:true}).click();
 await expect(row.getByText('Suspended',{exact:true})).toBeVisible();
 await row.getByRole('button',{name:'Restore',exact:true}).click();await expect(row.getByRole('button',{name:'Suspend',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Audit Log',exact:true}).click();
 for(const action of ['RESOLVE_REPORT','REMOVE_MESSAGE','REMOVE_LISTING','SUSPEND_USER','RESTORE_USER']) await expect(page.getByText(action+' on',{exact:false})).toBeVisible();
 expect(errors).toEqual([]);
 } finally {await context.close();await api.close();}
});

test('search, location/category/date filters, sorting and clearing work in the browser',async({browser})=>{
 const api=await backend();await api.seed();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 try{
 await page.goto('/');await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
 const search=page.getByPlaceholder('Search item titles and descriptions...');await search.fill('nonexistent');
 await expect(page.getByRole('heading',{name:'No matching items found'})).toBeVisible();
 await page.getByRole('button',{name:'Clear search'}).click();await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
 await page.getByRole('combobox',{name:'Filter by campus location'}).selectOption('Engineering Building (ENG)');await expect(page.getByRole('heading',{name:'No matching items found'})).toBeVisible();
 await page.getByRole('combobox',{name:'Filter by campus location'}).selectOption('Duncan Hall (DH)');await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
 await page.getByRole('button',{name:/^Filters/}).click();await page.getByRole('button',{name:'Keys',exact:true}).click();
 await page.getByRole('button',{name:'Show 0 Items',exact:true}).click();await expect(page.getByRole('heading',{name:'No matching items found'})).toBeVisible();
 await page.getByRole('button',{name:/^Filters/}).click();await page.getByRole('button',{name:'All Categories',exact:true}).click();await page.getByRole('button',{name:'Today',exact:true}).click();
 await page.getByRole('button',{name:'Show 0 Items',exact:true}).click();await expect(page.getByRole('heading',{name:'No matching items found'})).toBeVisible();
 await page.getByRole('button',{name:/^Filters/}).click();await page.getByRole('button',{name:'Anytime',exact:true}).click();await page.getByRole('button',{name:'Newest',exact:true}).click();
 await page.getByRole('button',{name:'Show 1 Item',exact:true}).click();await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
 await page.getByRole('button',{name:'Table / Ledger View'}).click();await expect(page.getByText('Silver laptop',{exact:true})).toBeVisible();
 }finally{await context.close();await api.close();}
});

test('database settings keep migration errors visible after saving a trailing-slash URL', async ({ browser }) => {
 const api = await backend();
 const context = await browser.newContext();
 await api.attach(context);
 await context.route('https://test-project.supabase.co/rest/v1/rpc/app_version', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'app_version is not installed' }) }));
 const page = await context.newPage();
 try {
  await page.goto('/');
  await page.getByRole('button', { name: 'Database connection', exact: true }).click();
  await page.getByPlaceholder('https://xyz.supabase.co').fill('https://test-project.supabase.co/');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog',{name:'Database connection'}).getByRole('alert')).toContainText('Connection failed or schema is outdated');
  await expect(page.getByRole('heading', { name: 'Database Connection', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('spartantrace_supabase_url'))).toBe('https://test-project.supabase.co');
 } finally { await context.close(); await api.close(); }
});

test('non-SJSU Google accounts are rejected and error params are cleared from the URL', async ({browser}) => {
 const api=await backend(); const context=await browser.newContext(); await api.attach(context); const page=await context.newPage();
 try {
  api.setOAuthEmail('personal@gmail.com');
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('@sjsu.edu');
  await expect(page.getByRole('button',{name:'Account menu'})).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('');
 } finally {await context.close();await api.close();}
});

test('an authenticated session restores after reload and expires after 30 minutes without activity', async ({browser}) => {
 const api=await backend(); const context=await browser.newContext(); await api.attach(context); const page=await context.newPage();
 try {
  await page.clock.install(); await page.goto('/'); await signIn(page,api,'finder');
  await page.reload(); await expect(page.getByRole('button',{name:'Account menu'})).toBeVisible();
  await page.clock.fastForward(31*60*1000);
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'My listings',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Report Item',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
 } finally {await context.close();await api.close();}
});

test('a readable legacy database shows setup instructions rather than an empty working registry', async ({browser}) => {
 const api=await backend(); const context=await browser.newContext(); await api.attach(context);
 await context.route('https://test-project.supabase.co/rest/v1/rpc/app_version', route=>route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'PGRST202',message:'Missing function'})}));
 const page=await context.newPage();
 try {
  await page.goto('/'); await expect(page.getByRole('alert')).toContainText('database setup is incomplete');
  await expect(page.getByRole('heading',{name:'Campus registry is clear'})).toHaveCount(0);
 } finally {await context.close();await api.close();}
});

test('mobile registry and sign-in fit a phone viewport', async ({browser}) => {
 const api=await backend();const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await api.attach(context);const page=await context.newPage();
 try {
  await page.goto('/');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await signIn(page,api,'looker');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 } finally {await context.close();await api.close();}
});

test('uploaded photos persist through posting and replacement on an existing listing', async ({browser}) => {
 const api=await backend();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 const original=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhcAAAAASUVORK5CYII=','base64');
 const replacement=Buffer.concat([original,Buffer.from('replacement')]);
 const originalUrl=`data:image/png;base64,${original.toString('base64')}`;
 const replacementUrl=`data:image/png;base64,${replacement.toString('base64')}`;
 try {
  await page.goto('/');await signIn(page,api,'finder');await page.getByRole('button',{name:'Report Item',exact:true}).click();
  await page.getByLabel('Upload item photo').setInputFiles({name:'found.png',mimeType:'image/png',buffer:original});
  await expect(page.getByText('Photo attached',{exact:true})).toBeVisible();
  await page.getByLabel('Item title').fill('Found headphones');await page.getByLabel('Description',{exact:true}).fill('Black wireless headphones with a blue case');
  await page.getByRole('button',{name:'Review listing',exact:true}).click();
  await page.getByRole('button',{name:'Publish to Registry'}).click();await page.getByRole('heading',{name:'Found headphones',exact:true}).click();
  await expect(page.getByRole('img',{name:'Found headphones',exact:true}).last()).toHaveAttribute('src',originalUrl);
  await page.getByRole('button',{name:'Edit Listing'}).click();
  await page.getByLabel('Replace photo',{exact:true}).setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:replacement});
  await expect(page.getByLabel('Photo URL',{exact:true})).toHaveValue(replacementUrl);
  await page.getByRole('button',{name:'Save Edits'}).click();
  await expect(page.getByRole('img',{name:'Found headphones',exact:true}).last()).toHaveAttribute('src',replacementUrl);
  await page.getByRole('button',{name:'Close dialog'}).click();await page.reload();
  await expect(page.getByRole('img',{name:'Found headphones',exact:true})).toHaveAttribute('src',replacementUrl);
 } finally {await context.close();await api.close();}
});

test('custom date bounds include older items, combine with other filters, and clear independently', async ({browser}) => {
 const api=await backend();await api.seed();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 try {
  await page.goto('/');await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
  await page.getByRole('button',{name:/^Filters/}).click();
  await page.getByRole('button',{name:'Custom dates',exact:true}).click();
  await page.getByLabel('Found from',{exact:true}).fill('2026-01-02');
  await expect(page.getByRole('button',{name:'Show 0 Items',exact:true})).toBeVisible();
  await page.getByLabel('Found through',{exact:true}).fill('2026-01-01');
  await expect(page.getByRole('alert')).toContainText('end date');
  await expect(page.getByRole('button',{name:/^Show \d/})).toBeDisabled();
  await page.getByLabel('Found from',{exact:true}).fill('2026-01-01');
  await expect(page.getByRole('button',{name:'Show 1 Item',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Keys',exact:true}).click();
  await expect(page.getByRole('button',{name:'Show 0 Items',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'All Categories',exact:true}).click();
  await page.getByRole('button',{name:'Show 1 Item',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
  await page.getByRole('combobox',{name:'Filter by campus location'}).selectOption('Engineering Building (ENG)');
  await expect(page.getByRole('heading',{name:'No matching items found'})).toBeVisible();
  await page.getByRole('button',{name:'Clear date range',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Filter by campus location'})).toHaveValue('Engineering Building (ENG)');
  await page.getByRole('combobox',{name:'Filter by campus location'}).selectOption('Duncan Hall (DH)');
  await expect(page.getByRole('heading',{name:'Silver laptop'})).toBeVisible();
 } finally {await context.close();await api.close();}
});

test('finder can delete their own listing anytime while non-owners cannot', async ({browser}) => {
 const api=await backend();await api.seed();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 page.on('dialog',dialog=>dialog.accept());
 try {
  await page.goto('/');await signIn(page,api,'looker');
  await page.getByRole('heading',{name:'Silver laptop'}).click();
  await expect(page.getByRole('button',{name:'Delete Listing'})).toHaveCount(0);
  await page.getByRole('button',{name:'Close dialog'}).click();
  await signOut(page);await signIn(page,api,'finder');
  await page.getByRole('heading',{name:'Silver laptop'}).click();
  await page.getByRole('button',{name:'Delete Listing'}).click();
  await expect(page.getByRole('heading',{name:'Silver laptop'})).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Silver laptop'})).toHaveCount(0);
 } finally {await context.close();await api.close();}
});

test('unsent ownership details do not carry over to another signed-in account', async ({browser}) => {
 const api=await backend();await api.seed();const context=await browser.newContext();await api.attach(context);const page=await context.newPage();
 try {
  await page.goto('/');await signIn(page,api,'looker');
  await page.getByRole('button',{name:'Claims & Messages'}).click();
  await page.getByPlaceholder('Message finder...').fill('Private unsent ownership details');
  await page.getByRole('button',{name:'Close chat'}).click();await signOut(page);
  await signIn(page,api,'finder');await page.getByRole('button',{name:'Claims & Messages'}).click();
  await expect(page.getByPlaceholder('Message looker...')).toHaveValue('');
  await expect(page.getByText('Private unsent ownership details',{exact:true})).toHaveCount(0);
 } finally {await context.close();await api.close();}
});
