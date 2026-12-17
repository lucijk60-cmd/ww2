import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Bot,
  ChevronRight,
  Code2,
  Cpu,
  FolderKanban,
  FolderOpen,
  Globe,
  History,
  LayoutDashboard,
  Menu,
  MonitorSmartphone,
  Moon,
  PanelRight,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { AgentTask, NavSection, NotificationItem, ThemeMode } from '../types/openmanus';
import { formatDuration, formatTimestamp, TaskStatusText } from './StatusLabel';

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'website-builder', label: 'Website Builder', icon: MonitorSmartphone },
  { id: 'software-dev', label: 'Software Developer', icon: Code2 },
  { id: 'browser', label: 'Browser Automation', icon: Globe },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'files', label: 'File Manager', icon: FolderOpen },
  { id: 'tasks', label: 'Task History', icon: History },
  { id: 'providers', label: 'Model Providers', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'docs', label: 'Documentation', icon: BookOpen },
];

interface WorkspaceShellProps {
  activeNav: NavSection;
  onNavigate: (nav: NavSection) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeModel: string;
  backendOnline: boolean;
  notifications: NotificationItem[];
  onMarkNotificationsRead: () => void;
  recentTasks: AgentTask[];
  children: ReactNode;
}

export function WorkspaceShell({
  activeNav,
  onNavigate,
  theme,
  onToggleTheme,
  activeModel,
  backendOnline,
  notifications,
  onMarkNotificationsRead,
  recentTasks,
  children,
}: WorkspaceShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const headerMenusRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeItem = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerMenusRef.current && !headerMenusRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSelectNav = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0B1020] dark:text-[#F8FAFC]">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 flex flex-col border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/90 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex items-center gap-2.5 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-display font-bold text-xs">
              OM
            </div>
            <span className="font-display font-semibold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              OpenManus
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800/90 text-xs text-slate-500 dark:text-slate-400 space-y-1 shrink-0">
          <div className="flex items-center justify-between">
            <span>Backend</span>
            <span className={backendOnline ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-rose-500 font-medium'}>
              {backendOnline ? 'Connected' : 'Offline'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Model</span>
            <span className="font-mono truncate text-slate-700 dark:text-slate-300" title={activeModel}>
              {activeModel}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area + Top Bar */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 px-4 lg:px-6 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500">Workspace</span>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-slate-400 shrink-0" />
              <h1 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div ref={headerMenusRef} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setActivityOpen((v) => !v);
                setNotifOpen(false);
                setProfileOpen(false);
              }}
              className={`p-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer ${
                activityOpen
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              aria-label="Toggle task activity panel"
              title="Task activity panel"
            >
              <PanelRight className="w-4 h-4" />
            </button>

            {/* Notifications Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-500" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] shadow-xl z-50">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkNotificationsRead}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-xs text-center text-slate-500 dark:text-slate-400">
                        No recent notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="px-4 py-2.5 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">{n.title}</span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {formatTimestamp(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 break-words">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 p-1 pr-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
                aria-label="User menu"
                aria-expanded={profileOpen}
              >
                {!avatarError ? (
                  <img
                    src="/src/assets/images/avatar_workspace_user_1797497935092.jpg"
                    alt="Workspace operator"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center">
                    <User className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  </div>
                )}
                <span className="hidden sm:inline text-xs font-medium text-slate-700 dark:text-slate-200">
                  Operator
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] shadow-xl z-50 p-2 space-y-1">
                  <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">Workspace Operator</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                      {activeModel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      handleSelectNav('providers');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Model Providers
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      handleSelectNav('settings');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Workspace Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      handleSelectNav('docs');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Documentation
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport + Responsive Right Activity Panel */}
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>

          {activityOpen && (
            <>
              <div
                className="fixed inset-0 z-30 bg-black/40 xl:hidden"
                onClick={() => setActivityOpen(false)}
              />
              <aside className="fixed right-0 top-14 bottom-0 z-40 w-80 max-w-[90vw] xl:static xl:z-auto border-l border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#111827] flex flex-col shrink-0 shadow-xl xl:shadow-none">
                <div className="h-12 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/90">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <Activity className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Recent Task Activity</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivityOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    aria-label="Close task activity panel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                  {recentTasks.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                      No tasks executed yet. Launch a task from Dashboard or AI Assistant.
                    </div>
                  ) : (
                    recentTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => {
                          setActivityOpen(false);
                          handleSelectNav('tasks');
                        }}
                        className="w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors space-y-1.5 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <TaskStatusText status={task.status} />
                          <span className="text-[11px] font-mono tabular-nums text-slate-400">
                            {formatDuration(task.durationMs)}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {task.flowType.replace('_', ' ')} · {task.steps.length} steps
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </aside>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
