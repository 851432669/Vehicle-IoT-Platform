package com.wisdommotor.gbos.common.excel.core.listener;

import com.wisdommotor.gbos.common.excel.core.result.ExcelResult;

import cn.idev.excel.read.listener.ReadListener;

/**
 * Excel 导入监听
 *
 * @author Lion Li
 */
public interface ExcelListener<T> extends ReadListener<T> {

    ExcelResult<T> getExcelResult();

}
