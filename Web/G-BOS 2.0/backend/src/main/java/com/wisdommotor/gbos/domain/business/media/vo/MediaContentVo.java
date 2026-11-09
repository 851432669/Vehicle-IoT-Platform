package com.wisdommotor.gbos.domain.business.media.vo;

/** 已授权媒体的内容响应，HTTP层决定下载或预览，不访问持久化层。 */
public record MediaContentVo(String fileName, String contentType, byte[] bytes) {}
