import type { Handler } from "@/api/background/utils";
import { ApiUtils } from "@/api/background/utils";
import { hasZKasConnection, zkasConnectionStore } from "@/lib/zkas/connection";
import { zkasKeyService } from "@/lib/zkas/key-service";

export const zkasGetAccountHandler: Handler = async (
  _tabId,
  message,
  sendResponse,
) => {
  const account = await zkasKeyService.publicAccount();
  // A grant change while the selection check is awaited, such as the website
  // being disconnected, must stop this response, as it does for daemon reads.
  const generation = zkasConnectionStore.getGeneration();
  const assertConnected = async () => {
    const connections = await zkasConnectionStore.list();
    if (
      !message.origin ||
      zkasConnectionStore.getGeneration() !== generation ||
      !hasZKasConnection(connections, message.origin, account)
    ) {
      throw new Error("Connect this website to ZKas first");
    }
  };
  await assertConnected();
  await zkasKeyService.checkSelection(account);
  await assertConnected();
  // A disconnect landing after that check, before this reply, stops it too.
  if (zkasConnectionStore.getGeneration() !== generation)
    throw new Error("Connect this website to ZKas first");
  sendResponse(
    ApiUtils.createApiResponse(message.id, {
      address: account.address,
      network: account.network,
    }),
  );
};
