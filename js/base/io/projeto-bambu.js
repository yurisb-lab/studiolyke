// Configuração do projeto do Bambu Studio (Metadata/project_settings.config) com a
// lista de filamentos certa (etapa 1.9c).
//
// Quando a pintura ganha um filamento novo (a cor de um modelo colorido), o 3MF precisa
// dizer ao Bambu quantos filamentos o projeto tem e a cor de cada um. Os ajustes de cada
// filamento são listas com um item por filamento: aqui elas crescem (copiando o último)
// ou encolhem até o número certo, e a cor de cada filamento é trocada pela do app.
//
// Modelo sem configuração do Bambu (GLB, OBJ, STL…): usa assets/presets/projeto-a1.json,
// a configuração de um projeto do próprio Yuri (Bambu Lab A1, bico 0,4 mm).

/** Ajustes com um item por filamento (os nomes "filament_*" também entram sempre). */
export const POR_FILAMENTO = new Set([
  'activate_air_filtration',
  'additional_cooling_fan_speed',
  'additional_fan_full_speed_layer',
  'chamber_temperatures',
  'circle_compensation_speed',
  'close_additional_fan_first_x_layers',
  'close_fan_the_first_x_layers',
  'compatible_printers',
  'complete_print_exhaust_fan_speed',
  'cool_plate_temp',
  'cool_plate_temp_initial_layer',
  'cooling_perimeter_transition_distance',
  'cooling_slowdown_logic',
  'counter_coef_1',
  'counter_coef_2',
  'counter_coef_3',
  'counter_limit_max',
  'counter_limit_min',
  'diameter_limit',
  'during_print_exhaust_fan_speed',
  'eng_plate_temp',
  'eng_plate_temp_initial_layer',
  'fan_cooling_layer_time',
  'fan_max_speed',
  'fan_min_speed',
  'filament_adaptive_volumetric_speed',
  'filament_adhesiveness_category',
  'filament_bridge_speed',
  'filament_change_length',
  'filament_colour',
  'filament_cooling_before_tower',
  'filament_cost',
  'filament_density',
  'filament_deretraction_speed',
  'filament_diameter',
  'filament_enable_overhang_speed',
  'filament_end_gcode',
  'filament_extruder_compatibility',
  'filament_extruder_variant',
  'filament_flow_ratio',
  'filament_flush_temp',
  'filament_flush_temp_fast',
  'filament_flush_volumetric_speed',
  'filament_ids',
  'filament_is_support',
  'filament_long_retractions_when_cut',
  'filament_long_retractions_when_ec',
  'filament_max_volumetric_speed',
  'filament_metal_stickiness',
  'filament_minimal_purge_on_wipe_tower',
  'filament_overhang_1_4_speed',
  'filament_overhang_2_4_speed',
  'filament_overhang_3_4_speed',
  'filament_overhang_4_4_speed',
  'filament_overhang_totally_speed',
  'filament_pre_cooling_temperature',
  'filament_pre_cooling_temperature_nc',
  'filament_preheat_temperature_delta',
  'filament_prime_volume',
  'filament_prime_volume_nc',
  'filament_printable',
  'filament_ramming_travel_time',
  'filament_ramming_travel_time_nc',
  'filament_ramming_volumetric_speed',
  'filament_ramming_volumetric_speed_nc',
  'filament_retract_before_wipe',
  'filament_retract_length_nc',
  'filament_retract_restart_extra',
  'filament_retract_when_changing_layer',
  'filament_retraction_distances_when_cut',
  'filament_retraction_distances_when_ec',
  'filament_retraction_length',
  'filament_retraction_minimum_travel',
  'filament_retraction_speed',
  'filament_scarf_gap',
  'filament_scarf_height',
  'filament_scarf_length',
  'filament_scarf_seam_type',
  'filament_self_index',
  'filament_settings_id',
  'filament_shrink',
  'filament_soluble',
  'filament_start_gcode',
  'filament_tower_interface_pre_extrusion_dist',
  'filament_tower_interface_pre_extrusion_length',
  'filament_tower_interface_print_temp',
  'filament_tower_interface_purge_volume',
  'filament_tower_ironing_area',
  'filament_type',
  'filament_velocity_adaptation_factor',
  'filament_vendor',
  'filament_wipe',
  'filament_wipe_distance',
  'filament_z_hop',
  'filament_z_hop_types',
  'full_fan_speed_layer',
  'hole_coef_1',
  'hole_coef_2',
  'hole_coef_3',
  'hole_limit_max',
  'hole_limit_min',
  'hot_plate_temp',
  'hot_plate_temp_initial_layer',
  'impact_strength_z',
  'long_retractions_when_ec',
  'no_slow_down_for_cooling_on_outwalls',
  'nozzle_temperature',
  'nozzle_temperature_initial_layer',
  'nozzle_temperature_range_high',
  'nozzle_temperature_range_low',
  'overhang_fan_speed',
  'overhang_fan_threshold',
  'override_process_overhang_speed',
  'pre_start_fan_time',
  'reduce_fan_stop_start_freq',
  'required_nozzle_HRC',
  'retraction_distances_when_ec',
  'slow_down_for_layer_cooling',
  'slow_down_layer_time',
  'slow_down_min_speed',
  'supertack_plate_temp',
  'supertack_plate_temp_initial_layer',
  'temperature_vitrification',
  'textured_plate_temp',
  'textured_plate_temp_initial_layer',
  'volumetric_speed_coefficients',
]);

/**
 * Devolve a configuração (objeto) com n filamentos e as cores/tipos de "filamentos"
 * ([{ cor, tipo }], um por filamento). cfg não é alterado.
 */
export function ajustarFilamentos(cfg, filamentos) {
  const r = JSON.parse(JSON.stringify(cfg));
  const n = filamentos.length;
  const antes = Array.isArray(r.filament_colour) ? r.filament_colour.length : 0;
  if (!n) return r;
  for (const [k, v] of Object.entries(r)) {
    if (!Array.isArray(v) || !antes) continue;
    if ((POR_FILAMENTO.has(k) || k.startsWith('filament_')) && v.length === antes) r[k] = tamanho(v, n);
  }
  // matriz de purga n × n e vetor 2n
  if (Array.isArray(r.flush_volumes_matrix) && r.flush_volumes_matrix.length === antes * antes) {
    const m = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m.push(i < antes && j < antes ? r.flush_volumes_matrix[i * antes + j] : i === j ? '0' : '280');
    }
    r.flush_volumes_matrix = m;
  }
  if (Array.isArray(r.flush_volumes_vector) && r.flush_volumes_vector.length === antes * 2) {
    r.flush_volumes_vector = Array.from({ length: n * 2 }, (_, i) => r.flush_volumes_vector[i] ?? '140');
  }
  // diferenças: [processo, filamento 1 … n, impressora]
  if (Array.isArray(r.different_settings_to_system) && r.different_settings_to_system.length === antes + 2) {
    const d = r.different_settings_to_system;
    r.different_settings_to_system = [d[0], ...tamanho(d.slice(1, -1), n), d[d.length - 1]];
  }
  r.filament_colour = filamentos.map((f, i) => (/^#[0-9a-f]{6}/i.test(f.cor || '') ? f.cor.slice(0, 7).toUpperCase() : r.filament_colour[i]));
  return r;
}

/**
 * A configuração com outros ajustes de impressão ({ enable_support: '0', … }). O Bambu só
 * respeita o que está na lista de diferenças do processo: cada ajuste mudado entra nela.
 * cfg não é alterado.
 */
export function comAjustes(cfg, ajustes) {
  if (!ajustes || !Object.keys(ajustes).length) return cfg;
  const d = Array.isArray(cfg.different_settings_to_system) ? [...cfg.different_settings_to_system] : [''];
  d[0] = [...new Set([...String(d[0] || '').split(';').filter(Boolean), ...Object.keys(ajustes)])].sort().join(';');
  return { ...cfg, ...ajustes, different_settings_to_system: d };
}

function tamanho(v, n) {
  if (v.length >= n) return v.slice(0, n);
  const r = [...v];
  while (r.length < n) r.push(v[v.length - 1]);
  return r;
}
