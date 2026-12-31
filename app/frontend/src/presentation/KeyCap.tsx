import {
  AppWindow, ArrowLeft, ArrowRight, Calculator, House, Mail, Music, Play, RefreshCw, Search, SkipBack, SkipForward,
  Square, Star, Volume1, Volume2, VolumeX, X, type LucideIcon,
} from 'lucide-react'

const icons: Record<string, LucideIcon> = {
  MediaTrackNext: SkipForward, MediaTrackPrevious: SkipBack, MediaPlayPause: Play, MediaStop: Square,
  AudioVolumeMute: VolumeX, AudioVolumeDown: Volume1, AudioVolumeUp: Volume2,
  BrowserBack: ArrowLeft, BrowserForward: ArrowRight, BrowserRefresh: RefreshCw, BrowserStop: X,
  BrowserSearch: Search, BrowserFavorites: Star, BrowserHome: House,
  LaunchMail: Mail, LaunchMediaPlayer: Music, LaunchApplication1: AppWindow, LaunchApplication2: Calculator,
}

// Надпись как на самой клавише: у мультимедийных это значок. Полное имя даёт keyName.
export function KeyCap({ name }: { name: string }) {
  const Icon = icons[name]
  if (Icon) return <Icon size={12} aria-hidden="true"/>
  return name === 'ScrollLock' ? 'ScrLk' : name
}
