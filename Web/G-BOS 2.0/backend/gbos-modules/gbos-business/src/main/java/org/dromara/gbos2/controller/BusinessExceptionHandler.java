package org.dromara.gbos2.controller;
import org.dromara.gbos2.domain.BusinessFault;
import org.dromara.gbos2.domain.vo.BusinessErrorVo;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.core.annotation.Order;
import org.springframework.core.Ordered;
/** 仅在HTTP边界映射领域错误，不在每层捕获和重复包装异常。 */
@RestControllerAdvice(basePackages="org.dromara.gbos2")
@Order(Ordered.HIGHEST_PRECEDENCE)
public class BusinessExceptionHandler {
    /** 映射稳定错误码，内部数据库和堆栈信息交给既有全局异常处理。 */
    @ExceptionHandler(BusinessFault.class)
    public ResponseEntity<BusinessErrorVo> handle(BusinessFault e){
        HttpStatus status=HttpStatus.BAD_REQUEST;
        if(e.code().equals("IDENTITY_REQUIRED"))status=HttpStatus.UNAUTHORIZED;
        if(e.code().equals("RESOURCE_NOT_ACCESSIBLE"))status=HttpStatus.NOT_FOUND;
        if(e.code().contains("CONFLICT") || e.code().equals("TERMINAL_ALREADY_BOUND") || e.code().equals("VEHICLE_IN_USE") || e.code().equals("TERMINAL_IN_USE"))status=HttpStatus.CONFLICT;
        return ResponseEntity.status(status).body(new BusinessErrorVo(e.code(),e.getMessage()));
    }

    /** 唯一键冲突仅在HTTP边界翻译，不泄露SQL和其他资源字段。 */
    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<BusinessErrorVo> duplicateIdentifier(){return ResponseEntity.status(HttpStatus.CONFLICT).body(new BusinessErrorVo("ASSET_IDENTIFIER_CONFLICT","VIN或终端号已存在，本次操作未保存"));}
}

