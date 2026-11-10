import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { GbosApp } from '@/components/sites/gbos/GbosApp';
/** 统一工作台入口；会话实际有效性继续由受权业务请求校验。 */
export default async function Workspace(){if(!(await cookies()).get('gbos2-session'))redirect('/login');return <GbosApp/>;}
