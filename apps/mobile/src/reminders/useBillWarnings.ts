import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { billWarningsOn, setBillWarnings } from './billWarningPref.js';
import { askForNotifications } from './permission.js';
import { requestReminderRefresh } from './schedule.js';
import { useNotificationAccess } from './useNotificationAccess.js';

/**
 * Whether this phone says when a bill is due tomorrow, and the switch for it.
 *
 * The switch is off while notifications are: one that looks on and never warns is worse than
 * none. Turning it on asks for them, or opens Settings once the phone will not ask again.
 */
export function useBillWarnings() {
  const [wanted, setWanted] = useState(true);
  const [access, setAccess] = useNotificationAccess();

  useEffect(() => {
    void billWarningsOn().then(setWanted);
  }, []);

  function ask() {
    void askForNotifications()
      .then((next) => {
        setAccess(next);
        if (next === 'granted') requestReminderRefresh();
      })
      .catch(() => undefined);
  }

  function change(on: boolean) {
    setWanted(on);
    // Planned again only once it is saved, since the plan reads what is saved.
    void setBillWarnings(on).then(requestReminderRefresh);
    if (!on) return;
    if (access === 'blocked') void Linking.openSettings();
    else ask();
  }

  return {
    on: wanted && (access === null || access === 'granted'),
    change,
    /** For the moment a bill is added, which is when a warning starts to mean something. */
    askIfWanted: () => {
      if (wanted) ask();
    },
  };
}
