package org.dromara.web.integration.n8n.domain.bo;

/** Explicit acknowledgement of the legacy flow's model/mail effects. */
public record N8nStartBatchBo(boolean confirmExternalEffects) { }
