package com.wisdommotor.gbos.business.telemetry;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

@Tag("dev")
class OriginalHistoryPageTest {
    @Test
    void aPartialArchivePageDoesNotSkipOrRepeatCurrentRows() {
        var history = new OriginalHistoryService(null, new ObjectMapper());
        List<String> all = IntStream.range(0, 19).mapToObj(Integer::toString).toList();
        var archived = all.subList(0, 7);
        var current = all.subList(7, 19);
        for (int number = 1; number <= 5; number++) {
            var query = new BusinessQueryBo(number, 4, Map.of());
            var result = history.combined(query, page -> pageOf(page, archived), page -> pageOf(page, current));
            assertEquals(all.size(), result.total());
            assertEquals(number, result.page());
            assertEquals(pageOf(query, all).rows(), result.rows());
        }
    }

    private static BusinessPageVo pageOf(BusinessQueryBo query, List<String> values) {
        int first = (int) Math.min(query.offset(), values.size());
        int last = Math.min(first + query.pageSize(), values.size());
        List<Map<String, Object>> rows = values.subList(first, last).stream()
                .map(value -> Map.<String, Object>of("_id", value)).toList();
        return new BusinessPageVo(rows, values.size(), query.page(), query.pageSize());
    }
}
