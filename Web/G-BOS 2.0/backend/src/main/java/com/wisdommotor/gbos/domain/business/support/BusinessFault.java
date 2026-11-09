package com.wisdommotor.gbos.domain.business.support;

/** 领域错误携带稳定错误码，由现有全局异常边界统一响应。 */
public final class BusinessFault extends IllegalArgumentException {
    private final String code;

    /** 创建不包含敏感数据的领域错误。 */
    public BusinessFault(String code, String message) {
        super(message);
        this.code = code;
    }

    /** 获取契约错误码。 */
    public String code() {
        return code;
    }
}
