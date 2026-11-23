package com.fleetwise.maintenance;

final class MaintenanceCycleKey {

    private MaintenanceCycleKey() {
    }

    static String from(MaintenanceSchedule schedule) {
        String dueDate = schedule.getNextDueDate() == null ? "-" : schedule.getNextDueDate().toString();
        String dueOdometer = schedule.getNextDueOdometerKm() == null
                ? "-"
                : schedule.getNextDueOdometerKm().stripTrailingZeros().toPlainString();
        return "maintenance:" + schedule.getId() + ":" + dueDate + ":" + dueOdometer;
    }
}
