package org.dromara.web.simulation.mapper;
import com.baomidou.mybatisplus.annotation.InterceptorIgnore;
import org.apache.ibatis.annotations.*;
/** Explicit tenant predicates: callers supply the server-authenticated tenant only. */
@Mapper
@InterceptorIgnore(tenantLine = "true")
public interface SimulationMapper {
    @Select("SELECT payload FROM gbos_simulation_state WHERE tenant_id=#{tenantId}")
    String load(@Param("tenantId") String tenantId);
    @Insert("INSERT INTO gbos_simulation_state(tenant_id,payload) VALUES(#{tenantId},#{payload}) ON DUPLICATE KEY UPDATE payload=VALUES(payload)")
    void save(@Param("tenantId") String tenantId, @Param("payload") String payload);
}
