import type { Metadata } from 'next';
import '../../public/brand/language-switch.css';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import './design-system.css';
import './variant.css';
import './overview.css';
import './atlas-navigation.css';
import './atlas-refresh.css';
import './atlas-exact-effects.css';
import './electric-brand.css';
import './responsive.css';
import './waiting-generating.css';
import './ai-features.css';
import '../../public/brand/platform-pointer.css';
export const metadata: Metadata = { title: 'G-BOS · 威驰腾车辆工作台', icons: {icon:'/brand/icon.svg',apple:'/brand/icon.svg'}, description: 'G-BOS 监控中心本地前端复刻，使用演示数据' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }
