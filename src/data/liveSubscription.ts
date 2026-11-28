import { onValue, ref, type Unsubscribe } from 'firebase/database';
import { firebaseServices } from '@/data/firebase';
import { useLiveStore, type NodeKey } from '@/data/liveStore';

const NODE_KEYS: ReadonlyArray<NodeKey> = [
  'connection',
  'environment',
  'cell_01',
  'cell_02',
  'pressure',
  'system',
  'diagnostics',
  'ml',
];

export function attachLiveListeners(deviceId: string): () => void {
  const rtdb = firebaseServices.rtdb;
  if (!rtdb) {
    useLiveStore.getState().setFirebaseConnected(false);
    return () => {};
  }

  const unsubs: Unsubscribe[] = [];
  const store = useLiveStore.getState();
  store.setListenerError(null);

  // Layer (b): app <-> Firebase RTDB (.info/connected)
  const connInfoRef = ref(rtdb, '.info/connected');
  unsubs.push(
    onValue(
      connInfoRef,
      (snap) => {
        useLiveStore.getState().setFirebaseConnected(snap.val() === true);
      },
      (err) => {
        useLiveStore.getState().setFirebaseConnected(false);
        useLiveStore.getState().setListenerError(err.message);
      },
    ),
  );

  // One listener per live/{deviceId}/{node}
  for (const node of NODE_KEYS) {
    const nodeRef = ref(rtdb, `live/${deviceId}/${node}`);
    unsubs.push(
      onValue(
        nodeRef,
        (snap) => {
          useLiveStore.getState().applyRawNode(node, snap.val());
        },
        (err) => {
          useLiveStore.getState().setListenerError(`Node ${node}: ${err.message}`);
        },
      ),
    );
  }

  const lastUpdateRef = ref(rtdb, `live/${deviceId}/last_update`);
  unsubs.push(
    onValue(
      lastUpdateRef,
      (snap) => {
        useLiveStore.getState().applyRawLastUpdate(snap.val());
      },
      (err) => {
        useLiveStore.getState().setListenerError(`last_update: ${err.message}`);
      },
    ),
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
    useLiveStore.getState().setFirebaseConnected(false);
  };
}
