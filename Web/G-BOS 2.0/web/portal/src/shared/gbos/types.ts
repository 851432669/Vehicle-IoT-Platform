export interface Envelope<T> {
  code: number;
  msg: string;
  data: T;
}
export interface Tenant {
  tenantId: string;
  companyName: string;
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
