import MetricCard from "@/components/ui/MetricCard";
import Notice from "@/components/ui/Notice";
import Panel from "@/components/ui/Panel";
import { Table } from "@/components/ui/StatTable";
import PlayerLink from "@/components/mlb/PlayerLink";
import { money } from "@/lib/draft";
import { shortDate } from "@/lib/mlb";
import { getOffseason, total, type Mover } from "@/lib/offseason";

/* A club's winter on one page: who it added, who it lost, and the WAR and
   salary that went each way. */

const signed = (n: number, text: string) => (n > 0 ? `+${text}` : text);
const cash = (n: number) => (n < 0 ? `-${money(-n)}` : money(n));

const CELL = "border-b border-grid px-3 py-1.5 whitespace-nowrap text-ink-2";

function Movers({ title, list, season }: { title: string; list: Mover[]; season: number }) {
  return (
    <Panel title={`${title} (${list.length})`}>
      {list.length === 0 ? (
        <Notice what="NOBODY YET" />
      ) : (
        <Table
          head={["PLAYER", "POS", "HOW", `${season} WAR`, `${season} SALARY`]}
          align="lclrr"
          maxHeight="none"
        >
          {list.map((m) => (
            <tr key={m.id} className="hover:bg-surface-2">
              <td className={CELL}>
                <PlayerLink id={m.id}>{m.name}</PlayerLink>
              </td>
              <td className={`${CELL} text-center`}>{m.pos || "—"}</td>
              <td className={CELL} title={m.note || undefined}>
                {m.how || "—"}
              </td>
              <td className={`${CELL} text-right tabular-nums`}>
                {m.war === null ? "—" : m.war.toFixed(1)}
              </td>
              <td className={`${CELL} text-right tabular-nums`}>{money(m.salary)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

export default async function TeamOffseason({ id, season }: { id: number; season: number }) {
  const off = await getOffseason(id, season);
  if (!off) return <Notice what="NO ROSTERS ON RECORD FOR THIS OFFSEASON" />;
  const { winter, added, lost, payroll } = off;
  const y = winter.season;
  const war = total(added, "war") - total(lost, "war");
  const salary = total(added, "salary") - total(lost, "salary");

  return (
    <div className="space-y-3">
      <Panel title={`${y}–${String(y + 1).slice(2)} Offseason`}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <MetricCard
            label="ROSTER MOVES"
            value={`+${added.length} / -${lost.length}`}
            sub="ADDED / LOST"
          />
          <MetricCard
            label="NET WAR"
            value={signed(war, war.toFixed(1))}
            sub={`${total(added, "war").toFixed(1)} IN · ${total(lost, "war").toFixed(1)} OUT`}
          />
          <MetricCard
            label="NET SALARY"
            value={signed(salary, cash(salary))}
            sub={`${money(total(added, "salary"))} IN · ${money(total(lost, "salary"))} OUT`}
          />
          <MetricCard label={`${y} PAYROLL`} value={money(payroll)} sub="BEFORE THE MOVES" />
        </div>
        <p className="mt-2 text-[12px] tracking-wider text-ink-3">
          40-MAN ROSTER ON {shortDate(winter.from)} AGAINST {shortDate(winter.to)}. WAR AND SALARY
          ARE FROM {y}, SO NEW CONTRACTS AREN&apos;T COUNTED, AND A PLAYER WITH NO {y} FIGURE
          COUNTS AS ZERO.
        </p>
      </Panel>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        <Movers title="Added" list={added} season={y} />
        <Movers title="Lost" list={lost} season={y} />
      </div>
    </div>
  );
}
