import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Segmented } from '../components/controls';
import { askPin } from '../components/prompts';
import { useData } from '../hooks/hooks';
import { showError } from '../store/store';
import { AttendanceAdmin } from './admin/AttendanceAdmin';
import { CourtsAdmin } from './admin/CourtsAdmin';
import { DataAdmin } from './admin/DataAdmin';
import { MembersAdmin } from './admin/MembersAdmin';
import { SettingsAdmin } from './admin/SettingsAdmin';

type Tab = 'members' | 'attendance' | 'settings' | 'courts' | 'data';

/** Unlocked until the page is reloaded or Lock is pressed. */
let unlocked = false;

export function Admin() {
  const data = useData();
  const [tab, setTab] = useState<Tab>('settings');
  const [, rerender] = useState(0);
  const locked = !!data.settings.adminPin && !unlocked;

  if (locked) {
    const unlock = async () => {
      const pin = await askPin('Enter the admin PIN');
      if (pin === undefined) return;
      if (pin === data.settings.adminPin) {
        unlocked = true;
        rerender((n) => n + 1);
      } else showError('Wrong PIN.');
    };
    return (
      <div className="page center">
        <h1>Admin</h1>
        <p className="lead">This area is locked with a PIN.</p>
        <button className="btn btn-xl btn-primary" onClick={unlock}><Icon name="lock" /> Unlock</button>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="row-between">
        <h1>Admin</h1>
        <div className="row">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'settings', label: 'Club settings' },
              { value: 'courts', label: 'Courts' },
              { value: 'members', label: 'Members' },
              { value: 'attendance', label: 'Attendance' },
              { value: 'data', label: 'Club night & data' },
            ]}
          />
          {data.settings.adminPin && (
            <button
              className="btn"
              onClick={() => {
                unlocked = false;
                window.location.hash = 'board';
              }}
            >
              <Icon name="lock" /> Lock
            </button>
          )}
        </div>
      </div>
      {tab === 'members' && <MembersAdmin />}
      {tab === 'attendance' && <AttendanceAdmin />}
      {tab === 'settings' && <SettingsAdmin />}
      {tab === 'courts' && <CourtsAdmin />}
      {tab === 'data' && <DataAdmin />}
    </div>
  );
}
