import {
  BookOpen,
  ChevronRight,
  CodeXml,
  Copy,
  Download,
  Ellipsis,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  House,
  LayoutGrid,
  PanelLeft,
  Puzzle,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
  Undo2,
  Redo2,
  Maximize,
  ZoomIn,
  ZoomOut,
  Sparkles,
  PanelRight,
  ArrowRight,
  FilePlus2,
  Files,
  Flag,
  Clipboard,
  Pause,
  Play,
  Check,
  Trophy,
  RefreshCw,
  ArrowLeft,
  MapPin,
  CalendarDays,
  Users,
  Pin,
  KeyRound,
  Keyboard,
  Workflow,
  Cog,
  MousePointerClick,
  Lightbulb,
  Radar,
  Eye,
  Car,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react';

const ICONS = {
  home: House,
  code: CodeXml,
  settings: Settings,
  plus: Plus,
  star: Star,
  edit: Pencil,
  copy: Copy,
  trash: Trash2,
  download: Download,
  upload: Upload,
  file: FileText,
  python: FileCode2,
  blocks: Puzzle,
  folder: FolderOpen,
  grid: LayoutGrid,
  sidebar: PanelLeft,
  search: Search,
  external: ExternalLink,
  close: X,
  more: Ellipsis,
  chevron: ChevronRight,
  book: BookOpen,
  undo: Undo2,
  redo: Redo2,
  fit: Maximize,
  zoomIn: ZoomIn,
  zoomOut: ZoomOut,
  tidy: Sparkles,
  panelRight: PanelRight,
  arrow: ArrowRight,
  newFile: FilePlus2,
  duplicate: Files,
  flag: Flag,
  clipboard: Clipboard,
  play: Play,
  pause: Pause,
  check: Check,
  trophy: Trophy,
  refresh: RefreshCw,
  back: ArrowLeft,
  place: MapPin,
  calendar: CalendarDays,
  users: Users,
  pin: Pin,
  key: KeyRound,
  keyboard: Keyboard,
  flow: Workflow,
  motor: Cog,
  bumper: MousePointerClick,
  touchled: Lightbulb,
  distance: Radar,
  optical: Eye,
  drivetrain: Car,
  chevronDown: ChevronDown,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

/** Icons from Lucide: one stroke weight throughout, coloured by `currentColor`. */
export function Icon({
  name,
  filled = false,
  size = 16,
}: {
  name: IconName;
  filled?: boolean;
  size?: number;
}) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      className="icon"
      size={size}
      strokeWidth={1.75}
      fill={filled ? 'currentColor' : 'none'}
      aria-hidden="true"
      focusable="false"
    />
  );
}
