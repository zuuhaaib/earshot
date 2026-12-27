/** Keeps the phone and the backend agreeing about who is logged in. */
import { useEffect } from 'react';
import type { EarshotApi } from '@/data';
import { onLoggedOut } from './accounts';
import { isCloudId } from './config';

/** Mount once inside the data provider. When the backend login ends and the phone still thinks it's that account, sign the phone out too. */
export function useCloudSessionSync(api: EarshotApi) {
  useEffect(
    () =>
      onLoggedOut(() => {
        api
          .getSession()
          .then((s) => (s.me && isCloudId(s.me.id) ? api.signOut() : undefined))
          .catch(() => {});
      }),
    [api],
  );
}
