# Nav2

**Nav2 (Navigation 2) plans collision-free paths for mobile robots and executes them through modular, lifecycle-managed action servers orchestrated by a Behavior Tree.** A client or RViz sends a target pose or sequence of waypoints; `bt_navigator` coordinates global planning, optional smoothing, local control, and recovery behaviors while `velocity_smoother` and `collision_monitor` keep commands safe. Because algorithms are loaded as plugins and separated from localization, the same stack works with a saved map, live SLAM, or mapless rolling windows.

https://github.com/jinyongnan810/ros-practice/tree/main/10.nav2

## 1. How Nav2 fits together

Reference notes and docs: [readme.md](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/readme.md), [Nav2 Documentation](https://docs.nav2.org/), [Navigation Concepts](https://docs.nav2.org/concepts/index.html)

Nav2 is built around four design ideas: **managed lifecycle nodes** for deterministic startup and health monitoring, **modular ROS 2 action servers** with async feedback and cancellation, **`pluginlib`-based algorithms** swapped via YAML, and **Behavior Tree orchestration** (`BehaviorTree.CPP`).

```mermaid
flowchart TD
    RVIZ["RViz / App Client: 2D Pose Estimate, Goal, Waypoints"]
    MAP_FILE["Saved Map: map.yaml / map.pgm"]
    SENSORS["Sensors: /scan, depth, IMU"]
    ODOM["Odometry: /odom"]

    subgraph Loc["Localization"]
        MAP_SRV["map_server"]
        AMCL["amcl"]
    end

    subgraph Orch["Orchestration"]
        WF["waypoint_follower"]
        BT["bt_navigator: Behavior Tree XML"]
    end

    subgraph Servers["Task Servers: Action + Plugins"]
        PLANNER["planner_server: Global Costmap"]
        SMOOTHER["smoother_server"]
        CONTROLLER["controller_server: Local Costmap"]
        BEHAVIOR["behavior_server: Spin, BackUp, Wait"]
    end

    subgraph Vel["Velocity & Safety"]
        VEL_SM["velocity_smoother"]
        COL_MON["collision_monitor"]
        BASE["Robot Base / Gazebo"]
    end

    LM["nav2_lifecycle_manager: transitions & heartbeat"]

    MAP_FILE --> MAP_SRV
    MAP_SRV -->|"/map"| AMCL
    MAP_SRV -->|"/map"| PLANNER
    SENSORS --> AMCL
    SENSORS --> PLANNER
    SENSORS --> CONTROLLER
    SENSORS --> COL_MON
    ODOM -->|"TF: odom to base_link"| AMCL
    RVIZ -->|"/initialpose"| AMCL
    AMCL -->|"TF: map to odom"| PLANNER
    AMCL -->|"TF: map to odom"| CONTROLLER

    RVIZ -->|"FollowWaypoints"| WF
    WF -->|"NavigateToPose"| BT
    RVIZ -->|"NavigateToPose"| BT

    BT -->|"ComputePathToPose"| PLANNER
    BT -->|"SmoothPath"| SMOOTHER
    BT -->|"FollowPath"| CONTROLLER
    BT -->|"Recoveries"| BEHAVIOR

    CONTROLLER -->|"cmd_vel_nav"| VEL_SM
    BEHAVIOR -->|"cmd_vel"| VEL_SM
    VEL_SM -->|"cmd_vel_smoothed"| COL_MON
    COL_MON -->|"cmd_vel"| BASE

    LM -.->|"manage & monitor"| Loc
    LM -.-> Orch
    LM -.-> Servers
    LM -.-> Vel
```

| Node / Server            | Role                                                              | Key Interfaces / Plugins                                                         |
| ------------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `bt_navigator`           | Runs Behavior Tree XML graphs for navigation goals                | Actions: `navigate_to_pose`, `navigate_through_poses`                            |
| `planner_server`         | Computes a collision-free global path on the global costmap       | `compute_path_to_pose` · `NavFn`, `SmacPlanner2D/Hybrid/Lattice`, `ThetaStar`    |
| `smoother_server`        | Smooths raw global paths for kinematic feasibility                | `smooth_path` · `SimpleSmoother`, `SavitzkyGolaySmoother`, `ConstrainedSmoother` |
| `controller_server`      | Tracks the path locally and avoids obstacles on the local costmap | `follow_path`, `cmd_vel_nav` · `DWB`, `MPPI`, `RegulatedPurePursuit`             |
| `behavior_server`        | Runs recovery and primitive behaviors when stuck                  | Actions: `spin`, `backup`, `wait`, `drive_on_heading`                            |
| `waypoint_follower`      | Sends ordered poses to Nav2 with optional per-stop task executors | Action: `follow_waypoints`                                                       |
| `velocity_smoother`      | Enforces velocity, acceleration, and deadband limits              | `cmd_vel_nav` → `cmd_vel_smoothed`                                               |
| `collision_monitor`      | Slows or stops velocity commands using live sensor safety zones   | `cmd_vel_smoothed` → `cmd_vel`                                                   |
| `map_server` / `amcl`    | Serves the static map and runs particle-filter localization       | Topic: `/map` · Subs: `/scan`, `/initialpose` · TF: `map → odom`                 |
| `nav2_lifecycle_manager` | Transitions managed nodes in order and checks bond heartbeats     | `/<node>/change_state`, `/lifecycle_manager_*/manage_nodes`                      |

In ROS 2 Jazzy, `enable_stamped_cmd_vel` switches velocity topics between `Twist` and `TwistStamped`.

## 2. Coordinate frames, costmaps, and lifecycle

Reference standard: [REP-105 Coordinate Frames](https://www.ros.org/reps/rep-0105.html)

Nav2 follows the standard **REP-105** TF2 transform chain:

```mermaid
flowchart LR
    MAP["map: world-fixed, drift-free, may jump"] -->|"amcl / SLAM"| ODOM["odom: continuous, drifts over time"]
    ODOM -->|"Wheel / EKF odometry"| BASE["base_link: robot chassis center"]
    BASE -->|"robot_state_publisher"| SENSOR["base_scan / sensors: LiDAR, camera, IMU"]
```

Costmap 2D grids combine layers (static map, obstacle/voxel, inflation, and optional filters such as keep-out zones or speed limits):

| Costmap          | Owner               | Frame  | Purpose                                                                       |
| ---------------- | ------------------- | ------ | ----------------------------------------------------------------------------- |
| `global_costmap` | `planner_server`    | `map`  | Full known map plus inflated obstacles for long-range path planning           |
| `local_costmap`  | `controller_server` | `odom` | Rolling window updated rapidly from live sensors for local obstacle avoidance |

`nav2_lifecycle_manager` brings nodes up in dependency order (localization → costmaps/servers → orchestrators) so servers never read uninitialized maps or TF frames:

```mermaid
stateDiagram-v2
    [*] --> Unconfigured
    Unconfigured --> Inactive: configure
    Inactive --> Active: activate
    Active --> Inactive: deactivate
    Inactive --> Unconfigured: cleanup
    Unconfigured --> Finalized: shutdown
    Inactive --> Finalized: shutdown
    Active --> Finalized: shutdown
    Finalized --> [*]
```

## 3. Behavior Tree orchestration

Default tree: `navigate_to_pose_w_replanning_and_recovery.xml` (see [readme.md](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/readme.md))

```mermaid
flowchart TD
    START(["NavigateToPose Goal"]) --> ROOT["RecoveryNode: retries = 6"]
    ROOT --> PIPE["PipelineSequence: plan while following"]
    PIPE --> RATE["RateController: ~1 Hz replanning"]
    RATE --> P_REC["RecoveryNode: retries = 1"]
    P_REC --> COMP["ComputePathToPose"]
    P_REC -.->|"on failure"| CLR_G["Clear global_costmap"]

    PIPE --> C_REC["RecoveryNode: retries = 1"]
    C_REC --> FOLLOW["FollowPath"]
    C_REC -.->|"on failure"| CLR_L["Clear local_costmap"]

    COMP -->|"valid path"| FOLLOW
    FOLLOW -->|"goal reached"| DONE(["SUCCESS"])

    ROOT -.->|"if pipeline fails"| SYS_REC["System Recovery: Clear, Spin, Wait, BackUp"]
    SYS_REC --> RETRY{"Retries left?"}
    RETRY -->|"Yes"| PIPE
    RETRY -->|"No"| FAIL(["ABORTED"])
```

- **`PipelineSequence`** feeds updated global paths from the `RateController` (`~1 Hz`) into `FollowPath` without stopping the robot on each replan.
- **`RecoveryNode`** retries locally first (clearing the affected costmap once) before escalating to `Spin`, `Wait`, and `BackUp` up to 6 times.

## 4. Map, localize, and navigate with TurtleBot3

Reference map and workspace: [map.yaml](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/map/map.yaml), [readme.md](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/readme.md)

On ROS 2 Jazzy, install the Nav2 and TurtleBot3 packages, build the workspace, and set `TURTLEBOT3_MODEL=waffle` in every TurtleBot3 terminal:

```bash
sudo apt install ros-jazzy-navigation2 ros-jazzy-nav2-bringup \
  ros-jazzy-nav2-simple-commander ros-jazzy-turtlebot3-teleop \
  ros-jazzy-turtlebot3-cartographer ros-jazzy-turtlebot3-navigation2 \
  ros-jazzy-rmw-cyclonedds-cpp

cd 10.nav2 && colcon build --symlink-install && source install/setup.bash
export TURTLEBOT3_MODEL=waffle
```

### Build a map with SLAM, then navigate

```bash
# Terminal 1: Gazebo world
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py

# Terminal 2: Cartographer SLAM (drive around with teleop_keyboard in Terminal 3)
ros2 launch turtlebot3_cartographer cartographer.launch.py use_sim_time:=True

# Save the map to map/map.yaml and map/map.pgm
ros2 run nav2_map_server map_saver_cli -f ./map/map
```

To navigate with the saved map, replace Cartographer with Nav2 + RViz:

```bash
ros2 launch turtlebot3_navigation2 navigation2.launch.py \
  map:=./map/map.yaml use_sim_time:=True
```

In RViz, set the initial pose with **2D Pose Estimate**, then send a single target with **Nav2 Goal** or multiple stops via **Start Waypoint Following**.

### Using Nav2 without a pre-saved map

Nav2 only needs a valid TF tree and costmap feeds—four deployment patterns are common:

| Approach                 | Pre-saved map?   | Replaces `map_server` + `amcl` with | Best for                                      |
| ------------------------ | ---------------- | ----------------------------------- | --------------------------------------------- |
| Map once → Localize      | Yes (built once) | Nothing (`map_server` + `amcl`)     | Stable indoor sites (warehouses, offices)     |
| Live SLAM + Nav2         | No               | `slam_toolbox` (online async)       | Unknown or changing indoor sites, exploration |
| Mapless (rolling window) | No               | `odom` / EKF (+ optional GPS)       | Outdoors, open spaces, target following       |
| CAD / floorplan seed     | Yes (blueprint)  | Nothing (still uses `amcl`)         | Large facilities where pre-scanning is slow   |

## 5. Send goals programmatically

Reference clients: [nav2_commander.py](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_py/nav2_commander_py/nav2_commander.py), [nav2_commander.cpp](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_cpp/src/nav2_commander.cpp)

Both workspace commanders support all three Nav2 navigation modes:

| Mode                  | Nav2 Action            | Behavior                                      |
| --------------------- | ---------------------- | --------------------------------------------- |
| `goal`                | `NavigateToPose`       | Drive to a single target pose                 |
| `waypoints` (default) | `FollowWaypoints`      | Visit discrete waypoints, stopping at each    |
| `through`             | `NavigateThroughPoses` | Pass continuously through a sequence of poses |

Both nodes wait for `amcl` and `bt_navigator` to report `active` via `<node>/get_state`. If `bt_navigator` is not active yet and no explicit initial pose is supplied, they auto-publish `(0.0, 0.0, 0.0)` to `/initialpose` so Nav2 activates without clicking **2D Pose Estimate**.

```bash
# Python (nav2_simple_commander / BasicNavigator)
ros2 run nav2_commander_py nav2_commander --mode goal --goal 1.5 0.5 0.0 \
  --ros-args -p use_sim_time:=true

# C++ (rclcpp_action)
ros2 run nav2_commander_cpp nav2_commander \
  --ros-args -p use_sim_time:=true -p mode:=through

# Direct CLI test without a commander package
ros2 action send_goal /navigate_to_pose nav2_msgs/action/NavigateToPose \
  "{pose: {header: {frame_id: 'map'}, pose: {position: {x: 1.5, y: 0.5, z: 0.0}, orientation: {w: 1.0}}}}"
```

In Python, pass `--mode` (`goal`, `waypoints`, `through`), `--goal X Y YAW`, or `--init X Y YAW`. In C++, set the matching ROS parameters (`mode`, `goal_x`/`goal_y`/`goal_yaw`, `set_initial_pose`, `init_x`/`init_y`/`init_yaw`, and `through_bt_xml`).

## 6. Troubleshoot navigation

Reference files to inspect: [nav2_commander.py](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_py/nav2_commander_py/nav2_commander.py), [nav2_commander.cpp](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_cpp/src/nav2_commander.cpp), [map.yaml](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/map/map.yaml)

| Symptom                                            | Check first                                                                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NavigateThroughPoses` fails with `error_code=202` | Jazzy `turtlebot3_navigation2` bug: `waffle.yaml` points to the `navigate_to_pose` BT; pass `navigate_through_poses_w_replanning_and_recovery.xml` explicitly |
| `bt_navigator` stays inactive after launch         | Publish an initial pose on `/initialpose` (or set **2D Pose Estimate** in RViz) so `amcl` broadcasts `map → odom`                                             |
| Waypoints fail or get skipped immediately          | Default coordinates `(1.0, 0.0)`, `(1.0, 1.0)`, `(0.0, 1.0)` must lie in free space on your saved `map/map.yaml`                                              |
| Robot ignores velocity commands                    | Verify `use_sim_time`, active lifecycle states, and whether `enable_stamped_cmd_vel` expects `Twist` or `TwistStamped`                                        |
| C++ client hangs while waiting for lifecycle state | Poll `get_state` asynchronously on a timer rather than blocking inside a single-threaded executor                                                             |
| Parameter or code changes have no effect           | Rebuild with `colcon build --symlink-install`, re-source `install/setup.bash`, and restart Nav2                                                               |

Follow the navigation pipeline end to end: sensors & odometry → `map_server` / `amcl` (`map → odom → base_link`) → `bt_navigator` → planner/smoother/controller/behavior servers → `velocity_smoother` → `collision_monitor` → `/cmd_vel`. Verify the map and TF tree first, confirm `amcl` and `bt_navigator` are active, and then layer on programmatic action clients.
