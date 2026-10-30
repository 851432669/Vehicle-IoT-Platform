import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'G-BOS · 前端克隆演示', description: 'G-BOS 监控中心本地前端复刻，使用演示数据' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }
