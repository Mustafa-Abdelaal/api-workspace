// U5 lab fixture: 30 planted accessibility defects (data-case="Dnn") that a dense developer tool can
// plausibly ship, a "clean" block built from Base UI 1.x the way Postboy uses it (data-case="CLEAN-*"),
// and three Postboy-specific patterns (data-case="P*") whose outcome we want to know.
// Each case is its own function so the ESLint run can map a message's line to a case.
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Tabs } from '@base-ui/react/tabs';
import { Menu } from '@base-ui/react/menu';
import { Dialog } from '@base-ui/react/dialog';
import { Select } from '@base-ui/react/select';
import { Checkbox } from '@base-ui/react/checkbox';
import { Combobox } from '@base-ui/react/combobox';
import { Tooltip } from '@base-ui/react/tooltip';

const Icon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1h10v10H1z" fill="currentColor" /></svg>
);

function D01() { return <button type="button"><Icon /></button>; } // icon-only button, no name
function D02() { return <input type="text" placeholder="Search endpoints" />; } // no label (placeholder only)
function D03() { return <p style={{ color: '#a3a3a3', fontSize: 11 }}>Last synced 3 minutes ago</p>; } // 2.5:1 text
function D04() { // pass/fail shown only by a coloured dot
  return <ul><li><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: '#22c55e' }} /> Step 1</li>
    <li><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: '#ef4444' }} /> Step 2</li></ul>;
}
function D05() { return <div className="clickable" onClick={() => {}}>Duplicate endpoint</div>; } // mouse-only
function D06() { return <button type="button" tabIndex={3}>Save</button>; } // positive tabindex
function D07() { return <button type="button" aria-hidden="true">Close panel</button>; } // focusable yet hidden
function D08() { // 16x16 targets 2px apart
  return <div style={{ display: 'flex', gap: 2 }}>{['Copy', 'Edit', 'Delete'].map((l) =>
    <button key={l} type="button" aria-label={l} style={{ width: 16, height: 16, padding: 0 }}><Icon /></button>)}</div>;
}
function D09() { return <button type="button" className="no-outline">Send</button>; } // focus indicator removed
function D10() { return <div><div role="tab" aria-selected="true" tabIndex={0}>Params</div></div>; } // tab outside a tablist
function D11() { return <input role="combobox" aria-label="Environment" />; } // combobox missing state
function D12() { return <div role="button" tabIndex={0}>Folder <button type="button">Rename</button></div>; } // nested interactive
function D13() { // status message appears with no live region
  const [saved, setSaved] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSaved(true), 300); return () => clearTimeout(t); }, []);
  return <div>{saved ? <span>Saved</span> : null}</div>;
}
function D14() { return <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="24" height="24" />; } // no alt
function D15() { return <input type="text" aria-labelledby="no-such-id" />; } // broken label reference
function D16() { return <h2></h2>; } // empty heading
function D17() { return <div className="flash">!</div>; } // 5 Hz full-contrast flash
function D18() { return <div className="marquee-wrap"><div className="marquee">GET /users 200 · POST /orders 201 · DELETE /cart 204</div></div>; } // moves forever
function D19() { // keyboard trap
  return <textarea aria-label="Body" onKeyDown={(e) => { if (e.key === 'Tab') e.preventDefault(); }} defaultValue="{}" />;
}
function D20() { return <span title="Stale: the contract changed since this example was saved">⚠ Example</span>; } // title-only info
function D21() { // drag-only reorder
  return <ul>{['Step A', 'Step B'].map((s) => <li key={s} draggable onDragStart={() => {}}>{s}</li>)}</ul>;
}
function D22() { return <div className="spinner" role="img" aria-label="Loading" />; } // ignores reduced motion
function D23() { // error state with the message not tied to the field
  return <div><input type="text" aria-label="Base URL" aria-invalid="true" /><span style={{ color: '#b91c1c' }}>Must start with http</span></div>;
}
function D24() { return <button type="button" className="faint-ring">Run</button>; } // focus ring at 1.3:1
function D25() { return <div><div role="option" aria-selected="false">production</div></div>; } // option outside listbox
function D26() { return <span aria-label="Last response status 500" className="dot" />; } // aria-label on a generic span
function D27() { return <button type="button" aria-label="Dispatch request">Send</button>; } // label not in name
function D28() { // text appears on hover only, not on focus
  return <span className="hover-tip-host"><button type="button">Retry</button><span className="hover-tip">Retries only failed threads</span></span>;
}
function D29() { return <a onClick={() => {}}>Open in new tab</a>; } // anchor with no href used as a button
function D30() { return <button type="button" style={{ background: '#2563eb', color: '#3b82f6' }}>Import</button>; } // 1.4:1 button text

// ---- Postboy-specific patterns ----
function P1() { // closable tabs: close button as a sibling of role="tab" inside the tablist (TabBar.tsx)
  return <div role="tablist" aria-label="Open tabs">
    {['GET /users', 'POST /orders'].map((t, i) => <span key={t} className="tabshell">
      <span role="tab" aria-selected={i === 0} tabIndex={i === 0 ? 0 : -1}>{t}</span>
      <button type="button" aria-label={`Close ${t}`}><Icon /></button></span>)}
  </div>;
}
function P2() { return <span role="img" aria-label="Last response status 200" className="dot ok" />; } // the fix for D26
function P3() { // a sidebar tree with one tab stop (FolderTreePanel.tsx pattern)
  return <ul role="tree" aria-label="Endpoints and folders">
    <li role="treeitem" aria-level={1} aria-expanded="true" tabIndex={0} aria-selected="false">Users
      <ul role="group"><li role="treeitem" aria-level={2} tabIndex={-1} aria-selected="false">GET /users</li></ul></li>
  </ul>;
}

// ---- Clean block: Base UI used as documented ----
function CleanTabs() {
  return <Tabs.Root defaultValue="params"><Tabs.List aria-label="Request parts">
    <Tabs.Tab value="params">Params</Tabs.Tab><Tabs.Tab value="headers">Headers</Tabs.Tab><Tabs.Tab value="body">Body</Tabs.Tab>
  </Tabs.List><Tabs.Panel value="params">p</Tabs.Panel><Tabs.Panel value="headers">h</Tabs.Panel><Tabs.Panel value="body">b</Tabs.Panel></Tabs.Root>;
}
function CleanMenu() {
  return <Menu.Root><Menu.Trigger id="menu-trigger">Account</Menu.Trigger><Menu.Portal><Menu.Positioner><Menu.Popup>
    <Menu.Item>Profile</Menu.Item><Menu.Item>Preferences</Menu.Item><Menu.Item>Sign out</Menu.Item>
  </Menu.Popup></Menu.Positioner></Menu.Portal></Menu.Root>;
}
function CleanDialog() {
  return <Dialog.Root><Dialog.Trigger id="dialog-trigger">Rename</Dialog.Trigger><Dialog.Portal><Dialog.Backdrop /><Dialog.Popup>
    <Dialog.Title>Rename endpoint</Dialog.Title><Dialog.Description>Pick a new name.</Dialog.Description>
    <label>Name <input id="dialog-name" defaultValue="List users" /></label><Dialog.Close>Cancel</Dialog.Close>
  </Dialog.Popup></Dialog.Portal></Dialog.Root>;
}
function CleanSelect() {
  return <Select.Root defaultValue="dev" items={{ dev: 'Development', prod: 'Production' }}>
    <Select.Trigger aria-label="Active environment"><Select.Value /></Select.Trigger>
    <Select.Portal><Select.Positioner><Select.Popup><Select.List>
      <Select.Item value="dev"><Select.ItemText>Development</Select.ItemText></Select.Item>
      <Select.Item value="prod"><Select.ItemText>Production</Select.ItemText></Select.Item>
    </Select.List></Select.Popup></Select.Positioner></Select.Portal></Select.Root>;
}
function CleanCheckbox() {
  return <div><Checkbox.Root aria-labelledby="cb-label" defaultChecked><Checkbox.Indicator>✓</Checkbox.Indicator></Checkbox.Root>
    <span id="cb-label">Send cookies</span></div>;
}
const VARS = ['baseUrl', 'token', 'tenantId'];
function CleanCombobox() {
  return <Combobox.Root items={VARS}><Combobox.Input aria-label="Variable" placeholder="Variable" />
    <Combobox.Portal><Combobox.Positioner><Combobox.Popup><Combobox.Empty>No match</Combobox.Empty>
      <Combobox.List>{(v) => <Combobox.Item key={v} value={v}>{v}</Combobox.Item>}</Combobox.List>
    </Combobox.Popup></Combobox.Positioner></Combobox.Portal></Combobox.Root>;
}
function CleanTooltip() {
  return <Tooltip.Provider><Tooltip.Root><Tooltip.Trigger aria-label="Copy URL" id="tip-trigger"><Icon /></Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Positioner><Tooltip.Popup>Copy URL</Tooltip.Popup></Tooltip.Positioner></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>;
}
function CleanLive() {
  const [msg, setMsg] = useState('');
  return <div><button type="button" onClick={() => setMsg('Saved')}>Save draft</button><div role="status">{msg}</div></div>;
}
function CleanDrag() { // drag handle plus buttons that do the same move (2.5.7)
  return <ul aria-label="Workflow steps">{['Step A', 'Step B'].map((s, i) => <li key={s}>{s}
    <button type="button" aria-label={`Move ${s} up`} disabled={i === 0}>↑</button>
    <button type="button" aria-label={`Move ${s} down`} disabled={i === 1}>↓</button></li>)}</ul>;
}

const cases = { D01, D02, D03, D04, D05, D06, D07, D08, D09, D10, D11, D12, D13, D14, D15, D16, D17, D18, D19, D20, D21, D22, D23, D24, D25, D26, D27, D28, D29, D30, P1, P2, P3 };
const clean = { CleanTabs, CleanMenu, CleanDialog, CleanSelect, CleanCheckbox, CleanCombobox, CleanTooltip, CleanLive, CleanDrag };

function App() {
  return <main>
    <h1>U5 accessibility lab</h1>
    {Object.entries(cases).map(([id, C]) => <section key={id} data-case={id} aria-label={id}><C /></section>)}
    {Object.entries(clean).map(([id, C]) => <section key={id} data-case={`CLEAN-${id.slice(5)}`} aria-label={id}><C /></section>)}
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
