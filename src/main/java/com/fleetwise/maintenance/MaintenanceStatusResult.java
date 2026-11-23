package com.fleetwise.maintenance;

public record MaintenanceStatusResult(
        MaintenanceStatus status,
        MaintenanceStatus dateStatus,
        MaintenanceStatus mileageStatus) {
}
