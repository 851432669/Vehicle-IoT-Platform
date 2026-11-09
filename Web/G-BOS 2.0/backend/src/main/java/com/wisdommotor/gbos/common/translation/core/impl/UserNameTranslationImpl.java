package com.wisdommotor.gbos.common.translation.core.impl;

import cn.hutool.core.convert.Convert;
import com.wisdommotor.gbos.common.core.service.security.UserService;
import com.wisdommotor.gbos.common.translation.annotation.TranslationType;
import com.wisdommotor.gbos.common.translation.constant.TransConstant;
import com.wisdommotor.gbos.common.translation.core.TranslationInterface;
import lombok.AllArgsConstructor;

/**
 * 用户名翻译实现
 *
 * @author Lion Li
 */
@AllArgsConstructor
@TranslationType(type = TransConstant.USER_ID_TO_NAME)
public class UserNameTranslationImpl implements TranslationInterface<String> {

    private final UserService userService;

    @Override
    public String translation(Object key, String other) {
        return userService.selectUserNameById(Convert.toLong(key));
    }
}
