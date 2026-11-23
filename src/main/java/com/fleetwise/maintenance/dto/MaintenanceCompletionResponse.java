package com.fleetwise.maintenance.dto;

public record MaintenanceCompletionResponse(
        MaintenanceScheduleResponse schedule,
        MaintenanceServiceRecordResponse serviceRecord) {
}
