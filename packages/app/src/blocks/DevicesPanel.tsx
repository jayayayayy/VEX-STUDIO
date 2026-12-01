import { useState } from 'react';
import {
  DEVICE_LABELS,
  PORT_COUNT,
  portsOf,
  type Device,
  type DeviceType,
} from '@viq/blocks-engine';
import { Icon, type IconName } from '../shell/Icon';

/** Device names may not be renamed to these, matching the converter's reserved names. */
const isName = (s: string) => /^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(s);

function nextName(type: DeviceType, devices: readonly Device[]): string {
  const base = type === 'touchled' ? 'touchled' : type;
  for (let n = 1; ; n++) {
    const name = `${base}_${n}`;
    if (!devices.some((d) => d.name === name)) return name;
  }
}

function freePort(devices: readonly Device[], skip: number[] = []): number {
  const used = new Set([...devices.flatMap(portsOf), ...skip]);
  for (let p = 1; p <= PORT_COUNT; p++) if (!used.has(p)) return p;
  return 1;
}

function newDevice(type: DeviceType, devices: readonly Device[]): Device {
  const name = nextName(type, devices);
  if (type === 'drivetrain') {
    const left = freePort(devices);
    return {
      type,
      name: devices.some((d) => d.name === 'drivetrain') ? name : 'drivetrain',
      leftPort: left,
      rightPort: freePort(devices, [left]),
      gyro: 'inertial',
      wheelTravel: 200,
    };
  }
  if (type === 'motor') return { type, name, port: freePort(devices), reversed: false };
  return { type, name, port: freePort(devices) };
}

const TYPE_ICON: Record<DeviceType, IconName> = {
  drivetrain: 'drivetrain',
  motor: 'motor',
  bumper: 'bumper',
  touchled: 'touchled',
  distance: 'distance',
  optical: 'optical',
};

/** Who uses each Smart Port, by port number. */
function portOwners(devices: readonly Device[]): Map<number, Device> {
  const m = new Map<number, Device>();
  for (const d of devices) for (const p of portsOf(d)) if (!m.has(p)) m.set(p, d);
  return m;
}

const portText = (d: Device): string => {
  const ports = portsOf(d);
  return ports.length > 1 ? `Ports ${ports.join(' and ')}` : `Port ${ports[0]}`;
};

/** A port menu that says which ports another device already uses. */
function PortSelect({
  value,
  onChange,
  label,
  owners,
  self,
}: {
  value: number;
  onChange: (p: number) => void;
  label: string;
  owners: ReadonlyMap<number, Device>;
  self: Device;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: PORT_COUNT }, (_, i) => {
        const owner = owners.get(i + 1);
        const taken = owner && owner !== self;
        return (
          <option key={i + 1} value={i + 1}>
            Port {i + 1}
            {taken ? ` (used by ${owner.name})` : ''}
          </option>
        );
      })}
    </select>
  );
}

/**
 * The robot's devices: a map of the 12 Smart Ports, one card per device that opens
 * to edit it, and buttons to add more. Shared by Blocks and Flow.
 */
export function DevicesPanel({
  devices,
  onChange,
}: {
  devices: Device[];
  onChange: (next: Device[], rename?: [string, string]) => void;
}) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const owners = portOwners(devices);
  const update = (i: number, patch: Partial<Device>) =>
    onChange(devices.map((d, j) => (j === i ? ({ ...d, ...patch } as Device) : d)));
  const hasDrivetrain = devices.some((d) => d.type === 'drivetrain');
  const add = (type: DeviceType) => {
    onChange([...devices, newDevice(type, devices)]);
    setOpen(devices.length);
  };
  const addable = (Object.keys(DEVICE_LABELS) as DeviceType[]).filter(
    (t) => t !== 'drivetrain' || !hasDrivetrain,
  );

  return (
    <div className="devices">
      <p className="muted small">
        What is plugged into each Smart Port. The program creates these devices for you, and steps
        and blocks choose them by name.
      </p>

      <section aria-label="Smart Ports">
        <h3 className="group-heading">Smart Ports</h3>
        <ol className="port-map">
          {Array.from({ length: PORT_COUNT }, (_, i) => {
            const p = i + 1;
            const owner = owners.get(p);
            const index = owner ? devices.indexOf(owner) : -1;
            return (
              <li key={p}>
                <button
                  className={owner ? 'port used' : 'port'}
                  disabled={!owner}
                  aria-label={owner ? `Port ${p}: ${owner.name}` : `Port ${p}: empty`}
                  title={
                    owner ? `${owner.name} (${DEVICE_LABELS[owner.type]})` : `Port ${p} is free`
                  }
                  onClick={() => setOpen(index)}
                >
                  <span className="port-num">{p}</span>
                  {owner ? (
                    <Icon name={TYPE_ICON[owner.type]} size={14} />
                  ) : (
                    <span className="port-dot" />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-label="Devices">
        <h3 className="group-heading">Devices</h3>
        {devices.length === 0 && (
          <p className="muted small">Nothing added yet. Add a device below.</p>
        )}
        <ul className="device-list">
          {devices.map((d, i) => {
            const draft = drafts[i] ?? d.name;
            const invalid = !isName(draft) || devices.some((o, j) => j !== i && o.name === draft);
            const isOpen = open === i;
            return (
              <li key={i} className={isOpen ? 'device open' : 'device'}>
                <div className="device-head">
                  <button
                    className="device-toggle"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : i)}
                  >
                    <span className="device-icon" aria-hidden="true">
                      <Icon name={TYPE_ICON[d.type]} size={16} />
                    </span>
                    <span className="device-title">
                      <strong>{d.name}</strong>
                      <span className="muted small">
                        {DEVICE_LABELS[d.type]} · {portText(d)}
                      </span>
                    </span>
                    <Icon name="chevronDown" size={14} />
                  </button>
                  <button
                    className="mini-btn"
                    aria-label={`Remove ${d.name}`}
                    title="Remove device"
                    onClick={() => {
                      setOpen(null);
                      onChange(devices.filter((_, j) => j !== i));
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
                {isOpen && (
                  <div className="device-body">
                    <label className="device-field wide">
                      <span>Name</span>
                      <input
                        type="text"
                        value={draft}
                        aria-invalid={invalid || undefined}
                        spellCheck={false}
                        onChange={(e) => setDrafts({ ...drafts, [i]: e.target.value })}
                        onBlur={() => {
                          const { [i]: _, ...rest } = drafts;
                          setDrafts(rest);
                          if (!invalid && draft !== d.name) {
                            onChange(
                              devices.map((x, j) => (j === i ? { ...x, name: draft } : x)),
                              [d.name, draft],
                            );
                          }
                        }}
                      />
                    </label>
                    {invalid && (
                      <p className="field-error small">
                        Use letters, digits and _, starting with a letter, and a name no other
                        device has.
                      </p>
                    )}
                    {d.type === 'drivetrain' ? (
                      <>
                        <label className="device-field">
                          <span>Left motor</span>
                          <PortSelect
                            label={`${d.name} left motor port`}
                            value={d.leftPort}
                            owners={owners}
                            self={d}
                            onChange={(p) => update(i, { leftPort: p })}
                          />
                        </label>
                        <label className="device-field">
                          <span>Right motor</span>
                          <PortSelect
                            label={`${d.name} right motor port`}
                            value={d.rightPort}
                            owners={owners}
                            self={d}
                            onChange={(p) => update(i, { rightPort: p })}
                          />
                        </label>
                        <label className="device-field">
                          <span>Turning sensor</span>
                          <select
                            value={d.gyro}
                            onChange={(e) =>
                              update(i, { gyro: e.target.value as 'inertial' | 'none' })
                            }
                          >
                            <option value="inertial">Brain’s Inertial Sensor</option>
                            <option value="none">None</option>
                          </select>
                        </label>
                        <label className="device-field">
                          <span>Wheel travel (mm)</span>
                          <input
                            type="number"
                            min={10}
                            max={2000}
                            value={d.wheelTravel}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              if (n >= 10 && n <= 2000) update(i, { wheelTravel: n });
                            }}
                          />
                        </label>
                      </>
                    ) : (
                      <label className="device-field">
                        <span>Port</span>
                        <PortSelect
                          label={`${d.name} port`}
                          value={d.port}
                          owners={owners}
                          self={d}
                          onChange={(p) => update(i, { port: p })}
                        />
                      </label>
                    )}
                    {d.type === 'motor' && (
                      <label className="device-field check wide">
                        <input
                          type="checkbox"
                          checked={d.reversed}
                          onChange={(e) => update(i, { reversed: e.target.checked })}
                        />
                        <span>Reverse direction</span>
                      </label>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Add a device">
        <h3 className="group-heading">Add a device</h3>
        <div className="device-add">
          {addable.map((t) => (
            <button key={t} className="device-add-btn" onClick={() => add(t)}>
              <Icon name={TYPE_ICON[t]} size={16} />
              <span>{DEVICE_LABELS[t]}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
