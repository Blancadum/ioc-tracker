export type NotificationPermissionResult = "unsupported" | NotificationPermission;

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionResult> {
  if (!isNotificationSupported()) return "unsupported";
  return Notification.requestPermission();
}

export function sendBrowserNotification(title: string, body: string): void {
  if (isNotificationSupported() && Notification.permission === "granted") {
    new Notification(title, { body });
  }
}
