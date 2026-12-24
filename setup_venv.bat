@echo off
echo Creating virtual environment...
python -m venv venv

echo.
echo Activating virtual environment...
call venv\Scripts\activate.bat

echo.
echo Installing dependencies...
pip install --upgrade pip
pip install -r requirements.txt

echo.
echo Virtual environment setup complete!
echo.
echo To activate in the future, run:
echo   venv\Scripts\activate
echo.
echo To run the application:
echo   uvicorn api.main:app --reload --port 8000
pause

