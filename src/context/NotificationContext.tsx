import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AppNotification } from '../types';
import { dbService } from '../services/db';
import { useAuth } from './AuthContext';

interface NotificationContextType {
  error: string;
  notifications: AppNotification[];
  unreadCount: number;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

/** Polls and manages in-app notifications for claims, messages, alerts, and moderation. */
export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const userId = useRef(user?.id);
  userId.current = user?.id;

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }
    try {
      const items = await dbService.getNotifications(user.id);
      if (userId.current === user.id) {
        setNotifications(items);
        setError('');
      }
    } catch (err) {
      if (userId.current === user.id) {
        setError(err instanceof Error ? err.message : 'Could not load notifications.');
      }
    }
  }, [user]);

  useEffect(() => {
    setNotifications([]);
    void refreshNotifications();
    const interval = setInterval(() => void refreshNotifications(), 6000);
    return () => clearInterval(interval);
  }, [refreshNotifications]);

  const markAsRead = async (id: string) => {
    await dbService.markNotificationRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllAsRead = async () => {
    if (!user) return;
    await dbService.markAllNotificationsRead(user.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <NotificationContext.Provider
      value={{
        error,
        notifications,
        unreadCount,
        markAsRead,
        markAllAsRead,
        refreshNotifications,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
