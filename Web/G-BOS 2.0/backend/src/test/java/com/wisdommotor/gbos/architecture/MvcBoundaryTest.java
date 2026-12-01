package com.wisdommotor.gbos.architecture;

import static org.junit.jupiter.api.Assertions.*;

import cn.dev33.satoken.annotation.SaCheckLogin;
import cn.dev33.satoken.annotation.SaCheckPermission;

import com.wisdommotor.gbos.controller.business.messaging.DirectMessageController;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** MVC边界与业务端点权限的结构回归，避免控制器绕过服务或暴露服务内部类型。 */
@Tag("dev")
class MvcBoundaryTest {
    /** 控制器不持有Mapper，所有业务端点具备显式权限且输出VO。 */
    @Test
    void controllersKeepServiceBoundary() throws ClassNotFoundException {
        var scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(RestController.class));
        var controllers = scanner.findCandidateComponents("com.wisdommotor.gbos.controller.business");
        assertEquals(16, controllers.size(), "全部业务控制器必须纳入架构检查");
        assertTrue(controllers.stream().anyMatch(type ->
                type.getBeanClassName().endsWith(".RepairWorkOrderController")), "维修工单必须纳入架构检查");
        for (var definition : controllers) {
            var controller = Class.forName(definition.getBeanClassName());
            for (var field : controller.getDeclaredFields()) {
                assertFalse(field.getType().getPackageName().startsWith("com.wisdommotor.gbos.mapper."), field.toString());
            }
            for (var method : controller.getDeclaredMethods()) {
                if (!AnnotatedElementUtils.hasAnnotation(method, RequestMapping.class)) continue;
                boolean personalMessage = controller == DirectMessageController.class
                        && !method.getName().equals("share") && !method.getName().equals("openReport");
                if (personalMessage) assertNotNull(controller.getAnnotation(SaCheckLogin.class), method.toString());
                else assertNotNull(method.getAnnotation(SaCheckPermission.class), method.toString());
                assertFalse(
                        method.getGenericReturnType().getTypeName().contains(".service."),
                        method.toString());
            }
        }
    }
}
