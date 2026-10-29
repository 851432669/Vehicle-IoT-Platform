package org.dromara.gbos2;

import cn.dev33.satoken.annotation.SaCheckPermission;
import org.dromara.gbos2.controller.AlarmController;
import org.dromara.gbos2.controller.FleetController;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.web.bind.annotation.RequestMapping;
import static org.junit.jupiter.api.Assertions.*;

/** MVC边界与业务端点权限的结构回归，避免控制器绕过服务或暴露服务内部类型。 */
@Tag("dev")
class MvcBoundaryTest {
    /** 控制器不持有Mapper，所有业务端点具备显式权限且输出VO。 */
    @Test void controllersKeepServiceBoundary() {
        for (Class<?> controller : new Class<?>[]{FleetController.class, AlarmController.class}) {
            for (var field : controller.getDeclaredFields()) {
                assertFalse(field.getType().getPackageName().endsWith(".mapper"),field.toString());
            }
            for (var method : controller.getDeclaredMethods()) {
                if (!AnnotatedElementUtils.hasAnnotation(method, RequestMapping.class)) continue;
                assertNotNull(method.getAnnotation(SaCheckPermission.class),method.toString());
                assertFalse(method.getGenericReturnType().getTypeName().contains(".service."),method.toString());
            }
        }
    }
}
