import { AppShell } from "@/components/AppShell";
import { TaskList } from "@/components/tasks/TaskList";

export default function HomePage() {
  return (
    <AppShell title="Bugün Toplanacaklar">
      <TaskList />
    </AppShell>
  );
}
