/** 顶栏（极简）：仅保留设置入口。 */
export function TopBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <header className="topbar">
      <button className="icon-btn" onClick={onOpenSettings} title="设置">
        ⚙
      </button>
    </header>
  )
}
