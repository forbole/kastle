import { useSyncExternalStore } from "react";

// Module memory on purpose: "Send fees lowered" is true of the combine that
// just ran, so it ends with the popup. The next open asks the wallet again.
export type DoneBanner = { combinedCount: number; resultCount: number };

const banners = new Map<string, DoneBanner>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const doneBannerKey = (networkId?: string, address?: string) =>
  networkId && address ? `${networkId}:${address}` : undefined;

export const readDoneBanner = (key: string | undefined) =>
  key === undefined ? undefined : banners.get(key);

export function setDoneBanner(key: string, value: DoneBanner): void {
  banners.set(key, value);
  emit();
}

export function clearDoneBanner(key: string): void {
  if (banners.delete(key)) emit();
}

export const useDoneBanner = (key: string | undefined) =>
  useSyncExternalStore(subscribe, () => readDoneBanner(key));
