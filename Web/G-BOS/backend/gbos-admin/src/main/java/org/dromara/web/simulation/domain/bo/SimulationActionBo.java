package org.dromara.web.simulation.domain.bo;

import jakarta.validation.constraints.NotBlank;

/** Local simulation action only; no device command or caller-selected tenant. */
public record SimulationActionBo(@NotBlank String action, @NotBlank String id) { }
