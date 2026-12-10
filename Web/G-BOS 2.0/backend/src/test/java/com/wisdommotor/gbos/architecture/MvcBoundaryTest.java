package com.wisdommotor.gbos.architecture;

import static org.junit.jupiter.api.Assertions.*;

import cn.dev33.satoken.annotation.SaCheckLogin;
import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.annotation.SaCheckRole;
import cn.dev33.satoken.annotation.SaIgnore;

import com.wisdommotor.gbos.common.encrypt.annotation.ApiEncrypt;
import com.wisdommotor.gbos.common.ratelimiter.annotation.RateLimiter;
import com.wisdommotor.gbos.controller.business.accounts.AccountApplicationController;
import com.wisdommotor.gbos.controller.business.asset.VehicleOrganizationController;
import com.wisdommotor.gbos.controller.business.flash.FlashRecordController;
import com.wisdommotor.gbos.controller.business.flash.FirmwareLibraryController;
import com.wisdommotor.gbos.controller.business.messaging.DirectMessageController;
import com.wisdommotor.gbos.controller.business.support.SupportTicketController;
import com.wisdommotor.gbos.controller.business.telemetry.CanDeviceController;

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
        assertEquals(22, controllers.size(), "全部业务控制器必须纳入架构检查");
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
                boolean publicApplication = controller == AccountApplicationController.class
                        && (method.getName().equals("submit") || method.getName().equals("requestRecovery"));
                if (publicApplication) {
                    assertNotNull(method.getAnnotation(SaIgnore.class), method.toString());
                    assertNotNull(method.getAnnotation(ApiEncrypt.class), method.toString());
                    assertNotNull(method.getAnnotation(RateLimiter.class), method.toString());
                } else {
                    assertNull(method.getAnnotation(SaIgnore.class), method.toString());
                    assertNull(controller.getAnnotation(SaIgnore.class), controller.getName());
                    // 上位机入口依赖登录身份，服务层复核部门、账号和管理员角色。
                    if (personalMessage || controller == FlashRecordController.class || controller == FirmwareLibraryController.class
                            || controller == SupportTicketController.class
                            || (controller == VehicleOrganizationController.class && method.getName().equals("directory"))) {
                        assertNotNull(controller.getAnnotation(SaCheckLogin.class), method.toString());
                    } else if (controller == AccountApplicationController.class) {
                        assertNotNull(method.getAnnotation(SaCheckLogin.class), method.toString());
                    } else if (controller != CanDeviceController.class) {
                        assertTrue(method.isAnnotationPresent(SaCheckPermission.class)
                                || method.isAnnotationPresent(SaCheckRole.class), method.toString());
                    }
                }
                assertFalse(
                        method.getGenericReturnType().getTypeName().contains(".service.")
                                || method.getGenericReturnType().getTypeName().contains(".mapper."),
                        method.toString());
            }
        }
    }
}
