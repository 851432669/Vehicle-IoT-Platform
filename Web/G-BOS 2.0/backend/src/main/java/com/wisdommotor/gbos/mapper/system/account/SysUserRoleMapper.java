package com.wisdommotor.gbos.mapper.system.account;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.wisdommotor.gbos.common.mybatis.core.mapper.BaseMapperPlus;
import com.wisdommotor.gbos.domain.system.account.SysUserRole;

import java.util.List;

/**
 * 用户与角色关联表 数据层
 *
 * @author Lion Li
 */
public interface SysUserRoleMapper extends BaseMapperPlus<SysUserRole, SysUserRole> {

    /**
     * 根据角色ID查询关联的用户ID列表
     *
     * @param roleId 角色ID
     * @return 关联到指定角色的用户ID列表
     */
    default List<Long> selectUserIdsByRoleId(Long roleId) {
        return this.selectObjs(new LambdaQueryWrapper<SysUserRole>()
            .select(SysUserRole::getUserId).eq(SysUserRole::getRoleId, roleId)
        );
    }

}
