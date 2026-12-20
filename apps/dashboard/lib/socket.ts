import { useEffect } from "react";
import { io, Socket } from "socket.io-client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "./utils";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3000";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(`${WS_URL}/events`, {
      transports: ["websocket", "polling"],
      autoConnect: true,
    });
  }
  return socket;
}

export function useWebSocketEvents() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const s = getSocket();
    const refreshOrders = () => {
      for (const key of ['orders', 'order-events', 'metrics']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    };
    const refreshKitchen = () => {
      void queryClient.invalidateQueries({ queryKey: ['kitchen'] });
    };
    const refreshBranding = () => {
      void queryClient.invalidateQueries({ queryKey: ['branding'] });
    };
    const refreshSettings = () => {
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
    };
    const onConnect = () => {
      s.emit('join:room', 'dashboard');
      s.emit('join:room', 'kds');
      refreshOrders();
      refreshKitchen();
    };
    const onCreated = (order: { orderNumber?: string; total?: number | string }) => {
      toast(`New Order ${order.orderNumber ?? 'Received'}`, {
        description: `Order total: ${formatPrice(Number(order.total ?? 0))}`,
        type: 'success',
      });
      refreshOrders();
      refreshKitchen();
    };
    const onStatus = (event: { orderNumber?: string; previousStatus: string; newStatus: string }) => {
      toast(`Order ${event.orderNumber ?? 'Updated'}`, {
        description: `Status changed from ${event.previousStatus} to ${event.newStatus}`,
        type: 'info',
      });
      refreshOrders();
      refreshKitchen();
    };
    s.on('connect', onConnect);
    s.on('order.created', onCreated);
    s.on('order.status_changed', onStatus);
    s.on('order.payment_changed', refreshOrders);
    s.on('kds.order_new', refreshKitchen);
    s.on('kds.order_updated', refreshKitchen);
    s.on('branding.changed', refreshBranding);
    s.on('settings.changed', refreshSettings);
    // The singleton may have connected before this effect mounted.
    if (s.connected) onConnect();

    return () => {
      s.off('connect', onConnect);
      s.off('order.created', onCreated);
      s.off('order.status_changed', onStatus);
      s.off('order.payment_changed', refreshOrders);
      s.off('kds.order_new', refreshKitchen);
      s.off('kds.order_updated', refreshKitchen);
      s.off('branding.changed', refreshBranding);
      s.off('settings.changed', refreshSettings);
    };
  }, [queryClient]);
}
