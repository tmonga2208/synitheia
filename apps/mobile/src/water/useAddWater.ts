import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatVolume, type LocalDate } from '@synitheia/shared';
import { api, isQueued } from '../api/client.js';
import { newObjectId } from '../offline/ids.js';
import { useAuth } from '../store/auth.js';
import { WATER_HOUR, momentOn } from '../today/pastDay.js';
import { hideGlass, refetchWater, showGlass, waterKey } from './waterCache.js';

function userTimezone(): string {
  return useAuth.getState().user?.timezone ?? 'UTC';
}

interface Glass {
  id: string;
  amountMl: number;
  /** When it was tapped: a glass sent after midnight still counts for the day it was drunk. */
  loggedAt: string;
  /** The earlier day it is for; null for today. */
  day: LocalDate | null;
}

/**
 * Logging a glass of water, the same way from the Trackers tile and the water screen.
 *
 * The glass shows at once, with its final id, so it can be removed before it reaches the
 * server. Offline it waits on the phone and is sent on the way back online; if the server
 * refuses it, it leaves the screen and the failure is reported (app/_layout.tsx).
 *
 * @param day an earlier day to add to, for a glass that was forgotten.
 */
export function useAddWater(day: LocalDate | null = null): (amountMl: number) => void {
  const queryClient = useQueryClient();

  const add = useMutation({
    meta: { failed: 'Couldn’t log water' },
    mutationFn: ({ id, amountMl, loggedAt }: Glass) =>
      api.offline.post<unknown>(
        '/water',
        { id, amountMl, loggedAt },
        `${formatVolume(amountMl)} of water`,
      ),

    onMutate: async ({ id, amountMl, loggedAt, day: on }: Glass) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: waterKey(on), exact: true }),
        queryClient.cancelQueries({ queryKey: ['today'] }),
      ]);
      showGlass(queryClient, { _id: id, amountMl, loggedAt }, on);
    },

    onError: (_error, { id, amountMl, loggedAt, day: on }) => {
      hideGlass(queryClient, { _id: id, amountMl, loggedAt }, on);
    },

    // Still on the phone: the screen already shows it, and the sync refetches when it lands.
    onSettled: (result) => {
      if (!isQueued(result)) refetchWater(queryClient);
    },
  });

  return (amountMl: number) => {
    const at = day === null ? new Date() : momentOn(day, userTimezone(), WATER_HOUR);
    add.mutate({ id: newObjectId(), amountMl, loggedAt: at.toISOString(), day });
  };
}
