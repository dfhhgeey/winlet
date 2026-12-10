// Скрывает консольное окно в release-сборке под Windows
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    win_island_lib::run();
}
