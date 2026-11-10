package com.wisdommotor.gbos.business.api;

import static org.junit.jupiter.api.Assertions.*;

import com.wisdommotor.gbos.controller.business.advice.BusinessExceptionHandler;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** HTTP边界状态回归，认证失败不得作为普通输入错误返回。 */
@Tag("dev")
class BusinessExceptionHandlerTest {
    @Test
    void mapsIdentityAndConcurrencyStatus() {
        var handler = new BusinessExceptionHandler();
        assertEquals(
                401,
                handler.handle(new BusinessFault("IDENTITY_REQUIRED", "需要登录"))
                        .getStatusCode()
                        .value());
        assertEquals(
                404,
                handler.handle(new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "不可访问"))
                        .getStatusCode()
                        .value());
        assertEquals(
                409,
                handler.handle(new BusinessFault("ALARM_VERSION_CONFLICT", "版本过期"))
                        .getStatusCode()
                        .value());
        assertEquals(
                400,
                handler.handle(new BusinessFault("PAGE_INVALID", "页码无效")).getStatusCode().value());
    }
}
