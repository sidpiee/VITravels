import { Users } from "lucide-react";
import { Popover, Tooltip } from "radix-ui";

const cardClass =
  "z-50 w-48 rounded-xl border border-border bg-popover px-4 py-3 text-popover-foreground shadow-lg";

type Rider = { id: string; name: string; note: string };

export function RideRiders({ riders }: { riders: Rider[] }) {
  return (
    <aside
      aria-label="Riders"
      className="flex w-14 lg:w-[70px] shrink-0 flex-col items-center border-r border-border bg-muted/60"
    >
      <Users
        aria-hidden="true"
        className="my-7 size-5 shrink-0 text-muted-foreground"
      />
      <Tooltip.Provider delayDuration={150}>
        <ul className="w-full space-y-4 overflow-y-auto py-2 [scrollbar-width:thin]">
          {riders.map(({ id, name, note }, i) => {
            const initial = name.charAt(0).toUpperCase();
            const avatarClass = ` size-10 place-items-center rounded-full font-heading2 font-medium outline-none hover:ring-2 hover:ring-ride-accent focus-visible:ring-2 focus-visible:ring-ride-accent ring-offset-2 ring-offset-card ${i === 0 ? "bg-linear-to-br from-ride-gradient-via to-ride-gradient-to text-ride-accent-foreground" : "bg-violet-100 text-violet-900 dark:bg-violet-300/15 dark:text-violet-100"}`;
            const details = (
              <>
                <p className="wrap-anywhere text-sm font-semibold">{name}</p>
                <p className="mt-1 text-xs text-ride-accent">
                  {i === 0 ? "Organizer" : "Passenger"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{note}</p>
              </>
            );
            return (
              <li key={id} className="flex justify-center">
                <Tooltip.Root>
                  <Tooltip.Trigger
                    type="button"
                    aria-label={name}
                    className={`hidden lg:grid ${avatarClass}`}
                  >
                    {initial}
                  </Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content
                      side="right"
                      sideOffset={14}
                      collisionPadding={12}
                      className={`hidden lg:block ${cardClass}`}
                    >
                      {details}
                      <Tooltip.Arrow className="fill-popover" />
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
                <Popover.Root>
                  <Popover.Trigger
                    type="button"
                    aria-label={name}
                    className={`grid lg:hidden ${avatarClass}`}
                  >
                    {initial}
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      aria-label={name}
                      side="right"
                      sideOffset={10}
                      collisionPadding={8}
                      className={`lg:hidden ${cardClass}`}
                    >
                      {details}
                      <Popover.Arrow className="fill-popover" />
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              </li>
            );
          })}
        </ul>
      </Tooltip.Provider>
    </aside>
  );
}
