package com.fleetwise.maintenance;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "maintenance.scheduler", name = "enabled", havingValue = "true")
public class MaintenanceScheduler {

    private final MaintenanceAlertService maintenanceAlertService;

    @Scheduled(
            cron = "${maintenance.scheduler.cron:0 0 6 * * *}",
            zone = "${maintenance.zone:Asia/Manila}")
    public void evaluateMaintenanceSchedules() {
        log.info("Running scheduled maintenance evaluation");
        maintenanceAlertService.evaluateAllActiveSchedules();
    }
}
