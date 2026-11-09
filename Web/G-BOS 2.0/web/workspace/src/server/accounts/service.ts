import type { NextRequest } from "next/server";
import { accessLevel, type AccountIdentity } from "@/lib/access-policy";
import {
  accountRepository,
  BackendError,
  type NativeRole,
  type NativeUser,
} from "./repository";
type Draft = {
  userId?: string;
  userName: string;
  nickName: string;
  email: string;
  phonenumber: string;
  status: string;
  level: string;
  password?: string;
};
/** 账号服务限定两类角色，所有资源都先由原生接口核查租户和数据范围。 */
export function accountService(request: NextRequest, actor: AccountIdentity) {
  if (accessLevel(actor) !== "admin")
    throw new BackendError("仅管理员可以管理账号", 403);
  const { call } = accountRepository(request);
  /** 白名单投影列表字段，密码及认证信息永不进入响应。 */
  function view(user: NativeUser) {
    return {
      _id: String(user.userId),
      用户名称: user.userName,
      用户昵称: user.nickName,
      邮箱: user.email,
      手机号: user.phonenumber,
      状态: user.status === "0" ? "正常" : "停用",
      创建时间: user.createTime,
      最近登录: user.loginDate || "—",
      _protected: String(user.userId) === "1" ? "1" : "0",
    };
  }
  /** 默认不附加创建日期条件，列表打开即查询当前授权范围内的全部账号。 */
  async function list(search: URLSearchParams) {
    const pageNum = Number(search.get("pageNum") || "1"),
      pageSize = Number(search.get("pageSize") || "10");
    if (
      !Number.isInteger(pageNum) ||
      pageNum < 1 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 200
    )
      throw new BackendError("分页参数须为正整数，每页最多200条", 400);
    const params = new URLSearchParams({
      pageNum: String(pageNum),
      pageSize: String(pageSize),
    });
    for (const key of ["userName", "status"])
      if (search.get(key)) params.set(key, search.get(key)!);
    const result = await call<{ rows: NativeUser[]; total: number }>(
      "/system/user/list?" + params,
    );
    return { rows: result.rows.map(view), total: result.total };
  }
  /** 角色编号由原生目录解析，客户端不能注入任意角色或组织编号。 */
  async function roleFor(level: string) {
    if (!["admin", "viewer"].includes(level))
      throw new BackendError("请选择管理员或非管理员", 400);
    const result = await call<{ rows: NativeRole[] }>(
      "/system/role/list?pageNum=1&pageSize=200&roleKey=" +
        (level === "admin" ? "gbos_admin" : "gbos_viewer"),
    );
    const role = result.rows.find(
      (role) =>
        role.status === "0" &&
        role.roleKey === (level === "admin" ? "gbos_admin" : "gbos_viewer"),
    );
    if (!role)
      throw new BackendError("两类业务角色尚未配置，请联系管理员", 409);
    return role.roleId;
  }
  /** 详情受原生数据范围控制，编辑不从分页行猜测完整记录。 */
  async function detail(id: string) {
    const result = await call<{
      data: {
        user: NativeUser;
        roleIds: (string | number)[];
        roles: NativeRole[];
        postIds: (string | number)[];
      };
    }>("/system/user/" + encodeURIComponent(id));
    if (result.data.user.tenantId !== actor.user.tenantId)
      throw new BackendError("无权访问其他租户的账号", 403);
    return result.data;
  }
  /** 只撤销同租户同账号的会话；在线列表按用户名筛选后仍逐个验证真实主体。 */
  async function revoke(user: NativeUser) {
    const sessions = await call<{
      rows: { userName: string; tokenId: string }[];
    }>("/monitor/online/list?userName=" + encodeURIComponent(user.userName));
    for (const session of sessions.rows) {
      let identity: AccountIdentity;
      try {
        identity = (
          await call<{ data: AccountIdentity }>(
            "/system/user/getInfo",
            "GET",
            undefined,
            session.tokenId,
          )
        ).data;
      } catch (error) {
        if (error instanceof BackendError && error.status === 401) continue;
        throw error;
      }
      if (
        identity.user.tenantId === user.tenantId &&
        String(identity.user.userId) === String(user.userId)
      )
        await call(
          "/monitor/online/" + encodeURIComponent(session.tokenId),
          "DELETE",
        );
    }
  }
  /** 内置管理员及当前登录账号不在此处改权或停用，避免误锁管理入口。 */
  function editable(id: string) {
    if (id === "1" || id === String(actor.user.userId))
      throw new BackendError("内置管理员和当前账号请使用个人中心维护", 400);
  }
  /** 新建账号使用当前管理员组织；编辑沿用原组织、岗位和未编辑字段。 */
  async function save(draft: Draft) {
    const id = draft.userId;
    if (
      !id &&
      (!draft.password ||
        draft.password.length < 6 ||
        draft.password.length > 30)
    )
      throw new BackendError("初始密码长度须为6至30位", 400);
    if (id) editable(id);
    const previous = id ? await detail(id) : null;
    const roleId = await roleFor(draft.level);
    const body = {
      ...(previous?.user || {}),
      userId: id,
      deptId: previous?.user.deptId || actor.user.deptId,
      userName: draft.userName,
      nickName: draft.nickName,
      email: draft.email,
      phonenumber: draft.phonenumber,
      status: draft.status,
      roleIds: [roleId],
      postIds: previous?.postIds || [],
      ...(!id ? { password: draft.password, sex: "2" } : {}),
    };
    await call("/system/user", id ? "PUT" : "POST", body);
    if (previous) await revoke(previous.user);
  }
  /** 密码只提交原生加密重置接口，成功后使旧登录会话失效。 */
  async function reset(id: string, password: string) {
    editable(id);
    if (
      typeof password !== "string" ||
      password.length < 6 ||
      password.length > 30
    )
      throw new BackendError("密码长度须为6至30位", 400);
    const previous = await detail(id);
    await call("/system/user/resetPwd", "PUT", { userId: id, password });
    await revoke(previous.user);
  }
  /** 删除仍使用原生软删除与数据范围约束，不删除其他账号或内置管理员。 */
  async function remove(id: string) {
    editable(id);
    const previous = await detail(id);
    await revoke(previous.user);
    await call("/system/user/" + encodeURIComponent(id), "DELETE");
  }
  return { list, detail, save, reset, remove };
}
