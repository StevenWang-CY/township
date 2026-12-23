/** Colophon — what these figures are, and what they are not. */
import { memo } from "react";
import { useScenario } from "../../hooks/useScenario";
import { count } from "./model/counting";
import { ACROSS, settled } from "./model/lines";
import { usePeople } from "./usePeople";

function Colophon() {
  const { scenario } = useScenario();
  const { all } = usePeople();
  const { core_notice, residents_notice, subjects_notice, outputs_notice } = scenario.responsible_use;
  const neighbors = all.filter((p) => !p.voice).length;
  return (
    <footer className="ledger-colophon ledger-column">
      <p className="lg-colophon-first">{settled(core_notice, ACROSS)}</p>
      <p>
        {residents_notice} {subjects_notice} {settled(outputs_notice, ACROSS)}
        {neighbors > 0 && settled(` Of the ${count(all.length)} residents, ${count(all.length - neighbors)} were written by hand. The other ${count(neighbors)} are neighbors the program made up, and rules decide when and why they change their minds.`, ACROSS)}
      </p>
    </footer>
  );
}

export default memo(Colophon);
