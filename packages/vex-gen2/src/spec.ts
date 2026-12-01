/**
 * The VEX IQ (2nd gen) Python API, as published at https://api.vex.com/iq2/home/python/
 * (retrieved 2026-11-11). Every signature, parameter name and allowed value
 * below was extracted from that reference; nothing is from memory. Facts from
 * other official VEX sources are noted where they are used.
 *
 * Format: one string per member, `name(param, optional?=VALUE/VALUE, ...)`.
 * `?` marks an optional parameter; `=` lists the values the reference names.
 * A trailing `-> Type` after a property name gives the type the property
 * holds; after a method's `)` it gives the type the call returns. `Type[]`
 * means a tuple of that type.
 *
 * Not covered yet: MicroPython libraries.
 */

export const DOCS_BASE = 'https://api.vex.com/iq2/home/python/';

export interface ClassSpec {
  name: string;
  /** Reference page, relative to DOCS_BASE. */
  page: string;
  /** Name the reference uses for an example object, also the VEXcode default where one exists. */
  example?: string;
  ctors?: string[];
  members: string[];
  /** Members shared with another class (e.g. MotorGroup has Motor's methods). */
  extends?: string;
  /** A name this app uses for something the reference leaves unnamed; not a name in VEX Python. */
  internal?: boolean;
}

const COLORS =
  'Color.BLACK/Color.BLUE/Color.BLUE_GREEN/Color.BLUE_VIOLET/Color.GREEN/Color.ORANGE/Color.PURPLE/Color.RED/Color.RED_ORANGE/Color.RED_VIOLET/Color.VIOLET/Color.WHITE/Color.YELLOW/Color.YELLOW_GREEN/Color.YELLOW_ORANGE';
const LED_COLORS =
  'Color.RED/Color.GREEN/Color.BLUE/Color.WHITE/Color.YELLOW/Color.ORANGE/Color.PURPLE/Color.RED_VIOLET/Color.VIOLET/Color.BLUE_VIOLET/Color.BLUE_GREEN/Color.YELLOW_GREEN/Color.YELLOW_ORANGE/Color.RED_ORANGE';
const VEL = 'PERCENT/RPM/VelocityUnits.DPS';
const ROT = 'DEGREES/TURNS';
const TEMP = 'TemperatureUnits.CELSIUS/TemperatureUnits.FAHRENHEIT';
const TORQUE = 'TorqueUnits.NM/TorqueUnits.INLB';

export const CLASSES: readonly ClassSpec[] = [
  {
    name: 'Brain',
    page: 'Sensing/Brain.html',
    example: 'brain',
    ctors: ['Brain()'],
    members: [
      'screen -> Screen',
      'battery -> Battery',
      'timer -> Timer',
      'sdcard -> SDCard',
      'buttonCheck -> BrainButton',
      'buttonLeft -> BrainButton',
      'buttonRight -> BrainButton',
      'play_sound(sound)',
      'play_note(octave, note, duration?)',
      'sound_off()',
      'program_stop()',
    ],
  },
  {
    name: 'Screen',
    page: 'Screen.html',
    members: [
      'print(text, precision?, opaque?)',
      'set_cursor(row, column)',
      'next_row()',
      `clear_row(row?, color?=${COLORS})`,
      'row()',
      'column()',
      'print_at(text, x, y, precision?, opaque?)',
      'get_string_width(string)',
      'get_string_height(string)',
      `clear_screen(color?=${COLORS})`,
      'set_font(fontname=MONO12/MONO15/MONO20/MONO30/MONO40/MONO60/PROP20/PROP30/PROP40/PROP60)',
      'set_pen_width(width)',
      `set_pen_color(color=${COLORS})`,
      `set_fill_color(color=${COLORS})`,
      'set_origin(x, y)',
      'draw_pixel(x, y)',
      'draw_line(x1, y1, x2, y2)',
      `draw_rectangle(x, y, width, height, color?=${COLORS})`,
      `draw_circle(x, y, radius, color?=${COLORS})`,
      'set_clip_region(x, y, width, height)',
      'render()',
      'draw_image_from_file(filename, x, y)',
    ],
  },
  {
    name: 'Battery',
    page: 'Sensing/Brain.html',
    members: ['capacity()', 'voltage(units?=MV/VOLT)', 'current()'],
  },
  {
    name: 'BrainButton',
    page: 'Sensing/Brain.html',
    members: ['pressed(callback, arg?)', 'released(callback, arg?)', 'pressing()'],
  },
  {
    name: 'Timer',
    page: 'Logic/Timer.html',
    ctors: ['Timer()'],
    members: [
      'time(units=MSEC/SECONDS)',
      'clear()',
      'system()',
      'system_high_res()',
      'event(callback, delay, arg?)',
    ],
  },
  {
    name: 'SDCard',
    page: 'SDCard.html',
    members: [
      'loadfile(filename, buffer?)',
      'savefile(filename, buffer?)',
      'appendfile(filename, buffer)',
      'is_inserted()',
      'filesize(filename)',
      'size(filename)',
      'exists(filename)',
    ],
  },
  {
    name: 'Drivetrain',
    page: 'Drivetrain.html',
    example: 'drivetrain',
    ctors: [
      'DriveTrain(lm, rm, wheelTravel?, trackWidth?, wheelBase?, units?=MM/INCHES/DistanceUnits.CM, externalGearRatio?)',
      'SmartDrive(lm, rm, g, wheelTravel?, trackWidth?, wheelBase?, units?=MM/INCHES/DistanceUnits.CM, externalGearRatio?)',
    ],
    members: [
      `drive(direction=FORWARD/REVERSE, velocity?, units?=${VEL})`,
      `drive_for(direction=FORWARD/REVERSE, distance, units?=INCHES/MM/DistanceUnits.CM, velocity?, units_v?=${VEL}, wait?=True/False)`,
      `turn(direction=LEFT/RIGHT, velocity?, units?=${VEL})`,
      `turn_for(direction=LEFT/RIGHT, angle, units?=${ROT}, velocity?, units_v?=${VEL}, wait?=True/False)`,
      `turn_to_heading(angle, units?=DEGREES, velocity?, units_v?=${VEL}, wait?=True/False)`,
      `turn_to_rotation(angle, units?=${ROT}, velocity?, units_v?=${VEL}, wait?=True/False)`,
      'stop(mode?=BRAKE/COAST/HOLD)',
      `set_drive_velocity(velocity, units?=${VEL})`,
      `set_turn_velocity(velocity, units?=${VEL})`,
      'set_stopping(mode=BRAKE/COAST/HOLD)',
      'set_timeout(value, units?=MSEC/SECONDS)',
      `set_heading(heading, units?=${ROT})`,
      `set_rotation(rotation, units?=${ROT})`,
      'set_turn_threshold(value)',
      'set_turn_constant(value)',
      `heading(units?=${ROT})`,
      `rotation(units?=${ROT})`,
      `velocity(units?=${VEL})`,
      'current(units?=CurrentUnits.AMP)',
      'is_moving()',
      'is_done()',
      'is_turning()',
      'power()',
      `torque(units?=${TORQUE})`,
      'efficiency()',
      `temperature(units?=${TEMP})`,
    ],
  },
  {
    name: 'Motor',
    page: 'Motion/Motor.html',
    ctors: [
      'Motor(smartport, gears?=GearSetting.RATIO_1_1/GearSetting.RATIO_2_1/GearSetting.RATIO_3_1, reverse?=True/False)',
    ],
    members: [
      `spin(direction=FORWARD/REVERSE, velocity?, units?=${VEL})`,
      `spin_for(direction=FORWARD/REVERSE, angle, units?=${ROT}, velocity?, units_v?=PERCENT/RPM, wait?=True/False)`,
      `spin_to_position(rotation, units=${ROT}, velocity?, units_v?=${VEL}, wait?=True/False)`,
      'stop(mode?=COAST/BRAKE/HOLD)',
      `set_velocity(velocity, units?=${VEL})`,
      `set_max_torque(value, units=PERCENT/${TORQUE})`,
      `set_position(position, units=${ROT})`,
      'set_stopping(mode=BRAKE/COAST/HOLD)',
      'set_timeout(value, units?=SECONDS/MSEC)',
      'set_reversed(value=True/False)',
      'reset_position()',
      `position(units?=${ROT})`,
      `velocity(units?=${VEL})`,
      'current(units?=CurrentUnits.AMP)',
      'is_done()',
      'is_spinning()',
      'direction()',
      'power()',
      `torque(units=${TORQUE})`,
      'efficiency()',
      `temperature(units?=${TEMP})`,
      'get_timeout()',
    ],
  },
  {
    name: 'MotorGroup',
    page: 'Motion/Motor.html',
    ctors: ['MotorGroup(*motors)'],
    extends: 'Motor',
    members: ['count()'],
  },
  {
    name: 'Pneumatic',
    page: 'Motion/Pneumatic.html',
    ctors: ['Pneumatic(smartport)'],
    members: [
      'extend(cylinder=CYLINDER1/CYLINDER2/CYLINDERALL)',
      'retract(cylinder=CYLINDER1/CYLINDER2/CYLINDERALL)',
      'pump_on()',
      'pump_off()',
      'pump(state=True/False)',
      'installed()',
    ],
  },
  {
    name: 'Bumper',
    page: 'Sensing/Bumper.html',
    ctors: ['Bumper(smartport)'],
    members: ['pressing()', 'pressed(callback, arg?)', 'released(callback, arg?)'],
  },
  {
    name: 'Touchled',
    page: 'Sensing/TouchLED.html',
    ctors: ['Touchled(smartport)'],
    members: [
      'pressed(callback, arg?)',
      'released(callback, arg?)',
      `on(value?=${LED_COLORS})`,
      'off()',
      'toggle()',
      `set_color(color?=${LED_COLORS})`,
      'set_fade(type=FadeType.FAST/FadeType.OFF/FadeType.SLOW)',
      'set_brightness(brightness)',
      `set_blink(color=${LED_COLORS}, ontime, offtime)`,
      'pressing()',
      'installed()',
    ],
  },
  {
    name: 'Gyro',
    page: 'Sensing/Gyro.html',
    ctors: ['Gyro(smartport)'],
    members: [
      'calibrate()',
      `set_heading(value, units?=${ROT})`,
      `set_rotation(value, units?=${ROT})`,
      'reset_heading()',
      'reset_rotation()',
      `heading(units?=${ROT})`,
      `rotation(units?=${ROT})`,
      'rate(units?=DPS/RPM/PERCENT)',
      'is_calibrating()',
      'installed()',
      'changed(callback, arg?)',
    ],
  },
  {
    name: 'ColorSensor',
    page: 'Sensing/ColorSensor.html',
    ctors: ['ColorSensor(smartport)'],
    members: [
      'object_detected(callback, args?)',
      'set_light(value=LedStateType.ON/LedStateType.OFF, units?=PERCENT)',
      'set_light_power(value)',
      'is_near_object()',
      'color()',
      'brightness()',
      'hue()',
      'installed()',
    ],
  },
  {
    name: 'Distance',
    page: 'Sensing/Distance.html',
    ctors: ['Distance(smartport)', 'Sonar(smartport)'],
    members: [
      'is_object_detected()',
      'distance(units?=MM/INCHES)',
      'object_distance(units?=MM/INCHES/DistanceUnits.CM)',
      'object_velocity()',
      'object_size()',
      'installed()',
    ],
  },
  {
    name: 'Optical',
    page: 'Sensing/Optical.html',
    ctors: ['Optical(smartport)'],
    members: [
      'set_light(state=LedStateType.OFF/LedStateType.ON)',
      'set_light_power(value)',
      'object_detect_threshold(value)',
      'is_near_object()',
      'color()',
      'brightness(readraw?=True/False)',
      'hue()',
      'rgb(raw?=True/False)',
      'installed()',
      'object_detected(callback, arg?)',
      'object_lost(callback, arg?)',
    ],
  },
  {
    name: 'Inertial',
    page: 'Inertial.html',
    example: 'brain_inertial',
    ctors: ['Inertial(smartport?)'],
    members: [
      `heading(units?=${ROT})`,
      `rotation(units?=${ROT})`,
      'calibrate()',
      `set_heading(value, units?=${ROT})`,
      `set_rotation(value, units?=${ROT})`,
      'is_calibrating()',
      'reset_heading()',
      'reset_rotation()',
      'changed(callback, arg?)',
      'acceleration(axis=XAXIS/YAXIS/ZAXIS)',
      'gyro_rate(axis=XAXIS/YAXIS/ZAXIS, units?=DPS/RPM/PERCENT)',
      `orientation(axis=ROLL/PITCH/YAW, units?=${ROT})`,
    ],
  },
  {
    name: 'AiVision',
    page: 'Vision/AI_Vision_Sensor.html',
    // The page's usage line reads `Vision(port, sigs)`, but its heading and every example use AiVision.
    ctors: ['AiVision(smartport, *sigs)'],
    members: [
      'take_snapshot(signature=AiVision.ALL_AIOBJS/AiVision.ALL_TAGS, count?) -> AiVisionObject[]',
      'installed()',
    ],
  },
  {
    // The reference calls these "objects" and gives no class name; this one is ours.
    // Every value except id and score is in pixels of the sensor's 320 by 240 picture.
    name: 'AiVisionObject',
    page: 'Vision/AI_Vision_Sensor.html',
    internal: true,
    members: [
      'exists -> bool',
      'width -> int',
      'height -> int',
      'centerX -> int',
      'centerY -> int',
      'angle -> int',
      'originX -> int',
      'originY -> int',
      'id -> int',
      'score -> int',
    ],
  },
  {
    name: 'Controller',
    page: 'Controller.html',
    example: 'controller',
    ctors: ['Controller()'],
    members: [
      'remote_control_code_enabled -> bool',
      'buttonEUp -> ControllerButton',
      'buttonEDown -> ControllerButton',
      'buttonFUp -> ControllerButton',
      'buttonFDown -> ControllerButton',
      'buttonLUp -> ControllerButton',
      'buttonLDown -> ControllerButton',
      'buttonRUp -> ControllerButton',
      'buttonRDown -> ControllerButton',
      'buttonL3 -> ControllerButton',
      'buttonR3 -> ControllerButton',
      'axisA -> ControllerAxis',
      'axisB -> ControllerAxis',
      'axisC -> ControllerAxis',
      'axisD -> ControllerAxis',
    ],
  },
  {
    name: 'ControllerButton',
    page: 'Controller.html',
    members: ['pressing()', 'pressed(callback, arg?)', 'released(callback, arg?)'],
  },
  {
    name: 'ControllerAxis',
    page: 'Controller.html',
    members: ['position()', 'changed(callback, arg?)'],
  },
  {
    name: 'Event',
    page: 'Logic/Events.html',
    ctors: ['Event()'],
    members: ['broadcast()', 'broadcast_and_wait()'],
  },
  {
    name: 'Color',
    page: 'Logic/Color_objects.html',
    ctors: ['Color(value)'],
    members: ['rgb(r, g, b)', 'hsv(h, s, v)', 'web(value)'],
  },
  {
    name: 'Thread',
    page: 'Logic/Threads.html',
    ctors: ['Thread(my_function)'],
    members: ['stop()'],
  },
];

/** Module-level functions. */
export const FUNCTIONS: readonly { sig: string; page: string }[] = [
  { sig: 'wait(time, units=MSEC/SECONDS)', page: 'Logic/Controls.html' },
  { sig: 'print(value, end?)', page: 'Console.html' },
  { sig: 'clear_console()', page: 'Console.html' },
  { sig: 'input(prompt?)', page: 'Console.html' },
  {
    sig: 'set_console_text_color(color=Color.BLACK/Color.BLUE/Color.CYAN/Color.GREEN/Color.ORANGE/Color.PURPLE/Color.RED/Color.WHITE/Color.YELLOW)',
    page: 'Console.html',
  },
  { sig: 'calibrate_drivetrain()', page: 'Drivetrain.html' },
];

/**
 * The IQ (2nd gen) Brain has 12 Smart Ports (VEX product page 228-6480 and the
 * VEX Library article "Connecting Devices to Smart Ports - IQ Brain").
 * The API writes them as Ports.PORTx.
 */
export const SMART_PORTS = 12;

/**
 * The first lines of a VEX IQ (2nd gen) Python program, as shown in the VEX
 * Library article "Data Logging with a VEX Brain and Sensors Using Python".
 */
export const PROGRAM_HEADER = 'from vex import *';
