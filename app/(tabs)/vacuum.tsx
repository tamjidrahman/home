import { useHome } from '../../src/home';
import { Screen } from '../../src/ui';
import { Vacuum, vacuumWords } from '../../src/Vacuum';

export default function VacuumTab() {
  const { home } = useHome();
  const vacuums = Object.entries(home?.vacuum ?? {});
  return (
    <Screen title="Vacuum" subtitle={vacuums.map(([, { status }]) => vacuumWords(status)).join(', ')}>
      {vacuums.map(([name, vacuum]) => (
        <Vacuum key={name} name={name} vacuum={vacuum} />
      ))}
    </Screen>
  );
}
