import { events } from "../../ipc";
import { registerFilterField } from "../../registry/filters";
import { always, registerPanel } from "../../registry/panels";
import { selectValues } from "../../state/query";
import { useAppStore } from "../../state/store";
import "./people.css";
import { BgIcon, CountsRow, GroupIcon, PeoplePanel, personLabel, SoloIcon } from "./PeoplePanel";
import {
  ANYONE,
  decodePick,
  encodePick,
  isRoleOn,
  pickNames,
  withAnyoneToggled,
  withPersonToggled,
  withRoleToggled,
  type PersonPick,
  type Role,
} from "./pick";
import { followScope, PEOPLE, usePeopleStore } from "./store";

const ROLE_ICONS: [Role, () => React.JSX.Element][] = [
  ["solo", SoloIcon],
  ["group", GroupIcon],
  ["background", BgIcon],
];

/** Names, then the icons of the roles on — all three when unrestricted, as the menu shows them. */
function PickValue({ pick }: { pick: PersonPick }) {
  return (
    <span className="pick-value">
      <span className="pick-names" title={pickNames(pick)}>{pickNames(pick)}</span>
      <span className="pick-roles">
        {ROLE_ICONS.filter(([role]) => isRoleOn(pick, role)).map(([role, Icon]) => (
          <span key={role} title={role}>
            <Icon />
          </span>
        ))}
      </span>
    </span>
  );
}

/** Roles on top (all on = any role), then who. */
function PersonMenuItems() {
  const people = usePeopleStore((s) => s.people);
  const query = useAppStore((s) => s.query);
  const setSelectValues = useAppStore((s) => s.setSelectValues);
  if (people === null || people.length === 0) {
    return <span className="menu-empty">no people found yet; see the People panel</span>;
  }
  const pick = decodePick(selectValues(query, "person"));
  const set = (next: PersonPick) => setSelectValues("person", encodePick(next));
  const check = (on: boolean) => <span className="menu-check">{on ? "✓" : ""}</span>;
  return (
    <>
      <div className="menu-roles">
        {ROLE_ICONS.map(([role, Icon]) => (
          <button
            key={role}
            className={isRoleOn(pick, role) ? "active" : undefined}
            onClick={() => set(withRoleToggled(pick, role))}
          >
            <Icon />
            {role}
          </button>
        ))}
      </div>
      <button onClick={() => set(withAnyoneToggled(pick))}>
        {ANYONE}
        {check(pick.who === "any")}
      </button>
      {people.map((person) => (
        <button key={person.id} onClick={() => set(withPersonToggled(pick, person.id))}>
          <span className="person-name" title={personLabel(person)}>{personLabel(person)}</span>
          <CountsRow person={person} />
          {check(pick.who !== "any" && pick.who.includes(person.id))}
        </button>
      ))}
    </>
  );
}

function IndexProgress() {
  const progress = usePeopleStore((s) => s.progress);
  if (!progress || progress.done >= progress.total) return null;
  return <span title="Looking for faces">{progress.done} / {progress.total}</span>;
}

export function registerPeople(): void {
  registerFilterField({
    kind: "flags",
    id: "person",
    label: "person",
    appliesTo: (scope) => scope?.kind === "folder",
    reads: [PEOPLE],
    Menu: PersonMenuItems,
    values: (_entry, data) => data.get(PEOPLE),
    describe: (values) => <PickValue pick={decodePick(values)} />,
  });

  registerPanel({
    id: "people",
    title: "People",
    component: PeoplePanel,
    Status: IndexProgress,
    icon: "☺",
    side: "left",
    order: 40,
    fill: false,
    when: always,
  });

  // Progress belongs to the folder it was started for; a new scope starts the feature over.
  void events.facesProgress.listen(({ payload }) => {
    if (payload.epoch === useAppStore.getState().epoch) {
      usePeopleStore.getState().setProgress({ done: payload.done, total: payload.total });
    }
  });
  followScope();
}
