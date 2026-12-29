# Nav2

**Nav2（Navigation 2）は、移動ロボットの衝突しない経路を計画し、Behavior Tree で制御されたライフサイクル管理付きのアクションサーバー群として実行するフレームワークです。** クライアントや RViz が目標姿勢やウェイポイントを送ると、`bt_navigator` が大域計画・平滑化・局所制御・リカバリを連携させ、`velocity_smoother` と `collision_monitor` を通じて安全な速度指令を出力します。アルゴリズムはプラグインとして分離されているため、保存済みマップ・リアルタイム SLAM・マップレス運用のいずれにも同じ構成を適用できます。

https://github.com/jinyongnan810/ros-practice/tree/main/10.nav2

## 1. Nav2 の全体像

参考ノートと公式ドキュメント: [readme.md](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/readme.md), [Nav2 Documentation](https://docs.nav2.org/), [Navigation Concepts](https://docs.nav2.org/concepts/index.html)

Nav2 は 4 つの設計方針で成り立っています。起動順序と死活監視を担う **ライフサイクルノード**、非同期フィードバックとキャンセルに対応した **モジュール型アクションサーバー**、YAML で差し替え可能な **`pluginlib` アルゴリズム**、そして **`BehaviorTree.CPP` によるオーケストレーション**です。

```mermaid
flowchart TD
    RVIZ["RViz / アプリ: 2D Pose Estimate・Goal・Waypoints"]
    MAP_FILE["保存済みマップ: map.yaml / map.pgm"]
    SENSORS["センサー: /scan・depth・IMU"]
    ODOM["オドメトリ: /odom"]

    subgraph Loc["自己位置推定"]
        MAP_SRV["map_server"]
        AMCL["amcl"]
    end

    subgraph Orch["オーケストレーション"]
        WF["waypoint_follower"]
        BT["bt_navigator: Behavior Tree XML"]
    end

    subgraph Servers["タスクサーバー: Action + Plugin"]
        PLANNER["planner_server: Global Costmap"]
        SMOOTHER["smoother_server"]
        CONTROLLER["controller_server: Local Costmap"]
        BEHAVIOR["behavior_server: Spin・BackUp・Wait"]
    end

    subgraph Vel["速度制限・安全"]
        VEL_SM["velocity_smoother"]
        COL_MON["collision_monitor"]
        BASE["ロボットベース / Gazebo"]
    end

    LM["nav2_lifecycle_manager: 遷移・ハートビート監視"]

    MAP_FILE --> MAP_SRV
    MAP_SRV -->|"/map"| AMCL
    MAP_SRV -->|"/map"| PLANNER
    SENSORS --> AMCL
    SENSORS --> PLANNER
    SENSORS --> CONTROLLER
    SENSORS --> COL_MON
    ODOM -->|"TF: odom → base_link"| AMCL
    RVIZ -->|"/initialpose"| AMCL
    AMCL -->|"TF: map → odom"| PLANNER
    AMCL -->|"TF: map → odom"| CONTROLLER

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

    LM -.->|"管理・監視"| Loc
    LM -.-> Orch
    LM -.-> Servers
    LM -.-> Vel
```

| ノード / サーバー        | 役割                                                           | 主なインターフェース / プラグイン                                                |
| ------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `bt_navigator`           | Behavior Tree XML を実行してナビゲーション目標を統括する       | Actions: `navigate_to_pose`, `navigate_through_poses`                            |
| `planner_server`         | 大域コストマップ上で衝突しない経路を計算する                   | `compute_path_to_pose` · `NavFn`, `SmacPlanner2D/Hybrid/Lattice`, `ThetaStar`    |
| `smoother_server`        | 生の経路を運動学的に追従しやすい形へ平滑化する                 | `smooth_path` · `SimpleSmoother`, `SavitzkyGolaySmoother`, `ConstrainedSmoother` |
| `controller_server`      | 局所コストマップ上で障害物を避けながら経路を追従する           | `follow_path`, `cmd_vel_nav` · `DWB`, `MPPI`, `RegulatedPurePursuit`             |
| `behavior_server`        | スタック時のリカバリや基本動作を実行する                       | Actions: `spin`, `backup`, `wait`, `drive_on_heading`                            |
| `waypoint_follower`      | 複数地点を順に送り、各停止地点で任意タスクを実行する           | Action: `follow_waypoints`                                                       |
| `velocity_smoother`      | 速度・加速度・デッドバンドの上下限を適用する                   | `cmd_vel_nav` → `cmd_vel_smoothed`                                               |
| `collision_monitor`      | センサーの安全ゾーンに応じて減速・停止させる                   | `cmd_vel_smoothed` → `cmd_vel`                                                   |
| `map_server` / `amcl`    | 静的マップの配信とパーティクルフィルタによる自己位置推定を行う | Topic: `/map` · Subs: `/scan`, `/initialpose` · TF: `map → odom`                 |
| `nav2_lifecycle_manager` | 管理対象ノードを順序どおりに遷移させ、ボンド死活監視を行う     | `/<node>/change_state`, `/lifecycle_manager_*/manage_nodes`                      |

ROS 2 Jazzy では `enable_stamped_cmd_vel` によって速度トピックの型が `Twist` と `TwistStamped` で切り替わります。

## 2. 座標フレーム・コストマップ・ライフサイクル

参考規格: [REP-105 Coordinate Frames](https://www.ros.org/reps/rep-0105.html)

Nav2 は標準の **REP-105** TF2 ツリーを前提に動作します。

```mermaid
flowchart LR
    MAP["map: ワールド固定・ドリフトなし（補正でジャンプあり）"] -->|"amcl / SLAM"| ODOM["odom: 連続・時間でドリフト"]
    ODOM -->|"車輪 / EKF オドメトリ"| BASE["base_link: 車体中心"]
    BASE -->|"robot_state_publisher"| SENSOR["base_scan / センサー: LiDAR・カメラ・IMU"]
```

Costmap 2D は静的マップ・障害物/ボクセル・インフレーション・任意のフィルター（進入禁止ゾーンや速度制限）などのレイヤーで構成されます。

| コストマップ     | 所有ノード          | フレーム | 役割                                                               |
| ---------------- | ------------------- | -------- | ------------------------------------------------------------------ |
| `global_costmap` | `planner_server`    | `map`    | 既知の全体マップと膨張障害物を使い、長距離の大域経路を計画する     |
| `local_costmap`  | `controller_server` | `odom`   | センサーで高速更新されるローリングウィンドウで局所障害物を回避する |

`nav2_lifecycle_manager` は依存順（自己位置推定 → コストマップ・各サーバー → オーケストレーター）にノードを起動し、未初期化のマップや TF を読む事態を防ぎます。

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

## 3. Behavior Tree による制御フロー

デフォルトのツリー: `navigate_to_pose_w_replanning_and_recovery.xml`（[readme.md](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/readme.md)）

```mermaid
flowchart TD
    START(["NavigateToPose 目標受信"]) --> ROOT["RecoveryNode: リトライ 6 回"]
    ROOT --> PIPE["PipelineSequence: 追従しながら再計画"]
    PIPE --> RATE["RateController: 約 1 Hz で再計画"]
    RATE --> P_REC["RecoveryNode: リトライ 1 回"]
    P_REC --> COMP["ComputePathToPose"]
    P_REC -.->|"失敗時"| CLR_G["global_costmap をクリア"]

    PIPE --> C_REC["RecoveryNode: リトライ 1 回"]
    C_REC --> FOLLOW["FollowPath"]
    C_REC -.->|"失敗時"| CLR_L["local_costmap をクリア"]

    COMP -->|"有効な経路"| FOLLOW
    FOLLOW -->|"目標到達"| DONE(["SUCCESS"])

    ROOT -.->|"パイプライン失敗時"| SYS_REC["システムリカバリ: Clear・Spin・Wait・BackUp"]
    SYS_REC --> RETRY{"リトライ残りあり?"}
    RETRY -->|"Yes"| PIPE
    RETRY -->|"No"| FAIL(["ABORTED"])
```

- **`PipelineSequence`** は、`RateController`（約 1 Hz）で更新された大域経路を、`FollowPath` を止めずに逐次流し込みます。
- **`RecoveryNode`** はまず該当コストマップのクリアで局所リトライし、解消しない場合に `Spin`・`Wait`・`BackUp` のシステムリカバリを最大 6 回実行します。

## 4. TurtleBot3 で地図作成とナビゲーションを行う

参考マップとワークスペース: [map.yaml](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/map/map.yaml), [readme.md](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/readme.md)

ROS 2 Jazzy で必要なパッケージをインストールしてビルドし、TurtleBot3 を扱う各ターミナルで `TURTLEBOT3_MODEL=waffle` を設定します。

```bash
sudo apt install ros-jazzy-navigation2 ros-jazzy-nav2-bringup \
  ros-jazzy-nav2-simple-commander ros-jazzy-turtlebot3-teleop \
  ros-jazzy-turtlebot3-cartographer ros-jazzy-turtlebot3-navigation2 \
  ros-jazzy-rmw-cyclonedds-cpp

cd 10.nav2 && colcon build --symlink-install && source install/setup.bash
export TURTLEBOT3_MODEL=waffle
```

### SLAM で地図を作ってナビゲーションする

```bash
# Terminal 1: Gazebo シミュレーション
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py

# Terminal 2: Cartographer SLAM（Terminal 3 の teleop_keyboard で探索）
ros2 launch turtlebot3_cartographer cartographer.launch.py use_sim_time:=True

# map/map.yaml と map/map.pgm を保存
ros2 run nav2_map_server map_saver_cli -f ./map/map
```

保存した地図で走行する場合は、Cartographer の代わりに Nav2 と RViz を起動します。

```bash
ros2 launch turtlebot3_navigation2 navigation2.launch.py \
  map:=./map/map.yaml use_sim_time:=True
```

RViz 上で **2D Pose Estimate** から初期姿勢を指定し、単一目標なら **Nav2 Goal**、複数地点なら **Start Waypoint Following** を使います。

### 事前マップなしで Nav2 を使うパターン

Nav2 は有効な TF ツリーとコストマップ入力があれば動作するため、用途に応じて次の 4 パターンを使い分けられます。

| アプローチ               | 事前マップ       | `map_server` + `amcl` の代替  | 向いている用途                       |
| ------------------------ | ---------------- | ----------------------------- | ------------------------------------ |
| 一度作成 → 位置推定      | あり（初回のみ） | なし（そのまま利用）          | 変化の少ない屋内（倉庫・オフィス）   |
| リアルタイム SLAM + Nav2 | なし             | `slam_toolbox`（オンライン）  | 未知・変化の多い屋内、自律探索       |
| マップレス（ローリング） | なし             | `odom` / EKF（＋任意の GPS）  | 屋外・広い空間・追従走行             |
| CAD / 図面シード         | あり（図面変換） | なし（`amcl` はそのまま利用） | 事前スキャンに時間がかかる大規模施設 |

## 5. プログラムから目標を送る

参考クライアント: [nav2_commander.py](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_py/nav2_commander_py/nav2_commander.py), [nav2_commander.cpp](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_cpp/src/nav2_commander.cpp)

ワークスペース内の Python / C++ クライアントは、どちらも次の 3 モードに対応しています。

| モード              | Nav2 アクション        | 動作                                         |
| ------------------- | ---------------------- | -------------------------------------------- |
| `goal`              | `NavigateToPose`       | 単一の目標姿勢へ移動する                     |
| `waypoints`（既定） | `FollowWaypoints`      | 各地点で停止しながら順にウェイポイントを回る |
| `through`           | `NavigateThroughPoses` | 複数の姿勢を停止せずに連続通過する           |

両ノードとも `<node>/get_state` で `amcl` と `bt_navigator` が `active` になるのを待ちます。初期姿勢が未指定で `bt_navigator` がまだ非アクティブな場合は、`(0.0, 0.0, 0.0)` を `/initialpose` に自動配信するため、RViz で **2D Pose Estimate** をクリックせずに起動できます。

```bash
# Python（nav2_simple_commander / BasicNavigator）
ros2 run nav2_commander_py nav2_commander --mode goal --goal 1.5 0.5 0.0 \
  --ros-args -p use_sim_time:=true

# C++（rclcpp_action）
ros2 run nav2_commander_cpp nav2_commander \
  --ros-args -p use_sim_time:=true -p mode:=through

# パッケージを使わない直接 CLI テスト
ros2 action send_goal /navigate_to_pose nav2_msgs/action/NavigateToPose \
  "{pose: {header: {frame_id: 'map'}, pose: {position: {x: 1.5, y: 0.5, z: 0.0}, orientation: {w: 1.0}}}}"
```

Python 版は `--mode`（`goal` / `waypoints` / `through`）・`--goal X Y YAW`・`--init X Y YAW` を受け取り、C++ 版は対応する ROS パラメーター（`mode`、`goal_x`/`goal_y`/`goal_yaw`、`set_initial_pose`、`init_x`/`init_y`/`init_yaw`、`through_bt_xml`）で制御します。

## 6. ナビゲーションを切り分けて調べる

確認対象: [nav2_commander.py](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_py/nav2_commander_py/nav2_commander.py), [nav2_commander.cpp](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/src/nav2_commander_cpp/src/nav2_commander.cpp), [map.yaml](https://github.com/jinyongnan810/ros-practice/blob/main/10.nav2/map/map.yaml)

| 症状                                                  | 最初に確認すること                                                                                                                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NavigateThroughPoses` が `error_code=202` で失敗する | Jazzy の `turtlebot3_navigation2` の不具合。`waffle.yaml` が `navigate_to_pose` 用 BT を指しているため、`navigate_through_poses_w_replanning_and_recovery.xml` を明示指定する |
| 起動後に `bt_navigator` が active にならない          | `/initialpose` を配信するか RViz の **2D Pose Estimate** を設定し、`amcl` が `map → odom` を出しているか確認する                                                              |
| ウェイポイントが即失敗・スキップされる                | 既定座標 `(1.0, 0.0)`・`(1.0, 1.0)`・`(0.0, 1.0)` が保存済み `map/map.yaml` の自由空間にあるか確認する                                                                        |
| ロボットが速度指令を無視する                          | `use_sim_time`、各ノードのライフサイクル状態、`enable_stamped_cmd_vel` に対する `Twist` / `TwistStamped` の一致を確認する                                                     |
| C++ クライアントがライフサイクル待機で固まる          | シングルスレッド executor 内でブロックせず、タイマーから `get_state` を非同期ポーリングする                                                                                   |
| 設定やコードの変更が反映されない                      | `colcon build --symlink-install` で再ビルドし、`install/setup.bash` を読み直してから Nav2 を再起動する                                                                        |

センサー・オドメトリ → `map_server` / `amcl`（`map → odom → base_link`）→ `bt_navigator` → プランナー・スムーザー・コントローラー・ビヘイビア各サーバー → `velocity_smoother` → `collision_monitor` → `/cmd_vel` の順に切り分けます。まずマップと TF、`amcl` / `bt_navigator` の active 状態を確認してから、アクションクライアントの動作を重ねます。
