// Mirrors home/config.toml.
export const LIGHTS: Record<string, { entity: string; automation: string }> = {
  living_room: { entity: 'light.living_room', automation: 'automation.living_room_lights_on_occupancy' },
  kitchen: { entity: 'light.kitchen', automation: 'automation.kitchen_dining_automated_lights' },
  dining_room: { entity: 'light.dining_room', automation: 'automation.kitchen_dining_automated_lights' },
  bedroom: { entity: 'light.bedroom', automation: 'automation.bedroom_lights_on_occupancy' },
  entryway: { entity: 'light.entryway', automation: 'automation.entryway_light_on_occupancy_or_door_open' },
  office: { entity: 'light.office', automation: 'automation.office_lights_on_occupancy' },
};

export const SPEAKERS: Record<string, string> = {
  living_room: 'media_player.living_room',
  dining_room: 'media_player.dining_room',
  kitchen: 'media_player.kitchen',
  office: 'media_player.office',
};

export const THERMOSTAT = 'climate.nest_learning_thermostat_4th_gen_thermostat';
export const VACUUM = 'vacuum.x40_ultra';
export const VACUUM_MAP = 'Map 1';

export const DOORS: Record<string, { sensor: string; lock?: string }> = {
  front_door: { sensor: 'binary_sensor.front_door_sensor' },
  back_door: { sensor: 'binary_sensor.back_door_sensor', lock: 'lock.aqara_smart_lock_u200_lock' },
};
