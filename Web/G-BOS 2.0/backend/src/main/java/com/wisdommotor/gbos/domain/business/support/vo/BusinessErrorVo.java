package com.wisdommotor.gbos.domain.business.support.vo;

/** HTTP业务错误视图，仅输出稳定业务码与可公开消息。 */
public record BusinessErrorVo(String code, String message) {}
