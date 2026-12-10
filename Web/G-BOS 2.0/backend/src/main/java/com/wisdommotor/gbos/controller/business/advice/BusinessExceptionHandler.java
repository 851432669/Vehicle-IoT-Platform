package com.wisdommotor.gbos.controller.business.advice;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessErrorVo;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** 仅在HTTP边界映射领域错误，不在每层捕获和重复包装异常。 */
@RestControllerAdvice(basePackages = "com.wisdommotor.gbos")
@Order(Ordered.HIGHEST_PRECEDENCE)
public class BusinessExceptionHandler {
    /** 日期、金额与请求结构转换错误仅在HTTP边界映射一次，不逐层包装。 */
    @ExceptionHandler({
        NumberFormatException.class,
        ArithmeticException.class,
        java.time.DateTimeException.class,
        org.springframework.http.converter.HttpMessageNotReadableException.class
    })
    public ResponseEntity<BusinessErrorVo> format() {
        return ResponseEntity.badRequest()
                .body(new BusinessErrorVo("FIELD_FORMAT_INVALID", "日期、数值或请求结构格式无效"));
    }

    /** 映射稳定错误码，内部数据库和堆栈信息交给既有全局异常处理。 */
    @ExceptionHandler(BusinessFault.class)
    public ResponseEntity<BusinessErrorVo> handle(BusinessFault e) {
        HttpStatus status = HttpStatus.BAD_REQUEST;
        if (e.code().equals("CAN_DISK_BACKPRESSURE")) status = HttpStatus.SERVICE_UNAVAILABLE;
        if (e.code().equals("FIRMWARE_STORAGE_UNAVAILABLE")) status = HttpStatus.SERVICE_UNAVAILABLE;
        if (e.code().equals("FIRMWARE_ADMIN_REQUIRED")) status = HttpStatus.FORBIDDEN;
        if (e.code().equals("IDENTITY_REQUIRED")) status = HttpStatus.UNAUTHORIZED;
        if (e.code().equals("RESOURCE_NOT_ACCESSIBLE")) status = HttpStatus.NOT_FOUND;
        if (e.code().contains("CONFLICT")
                || e.code().equals("TERMINAL_ALREADY_BOUND")
                || e.code().equals("VEHICLE_IN_USE")
                || e.code().equals("TERMINAL_IN_USE")) status = HttpStatus.CONFLICT;
        return ResponseEntity.status(status).body(new BusinessErrorVo(e.code(), e.getMessage()));
    }

    /** 唯一键冲突仅在HTTP边界翻译，不泄露SQL和其他资源字段。 */
    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<BusinessErrorVo> duplicateIdentifier() {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new BusinessErrorVo("ASSET_IDENTIFIER_CONFLICT", "唯一标识已存在，本次操作未保存"));
    }
}
