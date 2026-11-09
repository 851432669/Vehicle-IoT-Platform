package com.wisdommotor.gbos.controller.system.social;

import lombok.RequiredArgsConstructor;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.satoken.utils.LoginHelper;
import com.wisdommotor.gbos.common.web.core.BaseController;
import com.wisdommotor.gbos.domain.system.social.vo.SysSocialVo;
import com.wisdommotor.gbos.service.system.social.ISysSocialService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 社会化关系
 *
 * @author thiszhc
 * @date 2023-06-16
 */
@Validated
@RequiredArgsConstructor
@RestController
@RequestMapping("/system/social")
public class SysSocialController extends BaseController {

    private final ISysSocialService socialUserService;

    /**
     * 查询社会化关系列表
     */
    @GetMapping("/list")
    public R<List<SysSocialVo>> list() {
        return R.ok(socialUserService.queryListByUserId(LoginHelper.getUserId()));
    }

}
