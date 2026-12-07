import {
  BookOpen,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Database,
  Layers,
  Shield,
  Terminal,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';

interface ServiceIconProps {
  name: string;
  className?: string;
}

export function ServiceIcon({ name, className = 'h-5 w-5' }: ServiceIconProps) {
  const key = name.toLowerCase();
  switch (key) {
    case 'terminal':
      return <Terminal className={className} aria-hidden="true" />;
    case 'shield':
      return <Shield className={className} aria-hidden="true" />;
    case 'cpu':
      return <Cpu className={className} aria-hidden="true" />;
    case 'database':
      return <Database className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'trophy':
      return <Trophy className={className} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} aria-hidden="true" />;
    case 'users':
      return <Users className={className} aria-hidden="true" />;
    case 'zap':
      return <Zap className={className} aria-hidden="true" />;
    case 'code':
      return <Code2 className={className} aria-hidden="true" />;
    case 'book':
      return <BookOpen className={className} aria-hidden="true" />;
    default:
      return <Cloud className={className} aria-hidden="true" />;
  }
}
