export interface Envelope<T> {
  code: number;
  msg: string;
  data: T;
}
export interface Tenant {
  tenantId: string;
  companyName: string;
}
// 继承认证入口关闭多租户时，不返回voList；界面应按开关隐藏企业输入。
export interface LoginTenantList {
  tenantEnabled?: boolean;
  voList?: Tenant[] | null;
}
export interface Captcha {
  img: string;
  uuid: string;
  captchaEnabled?: boolean;
}
export interface Identity {
  user: { userName: string; nickName: string; tenantId: string };
  permissions: string[];
  roles: string[];
}
export interface Credentials {
  tenantId: string;
  username: string;
  password: string;
  code: string;
  uuid: string;
}
